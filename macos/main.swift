import Cocoa
import SwiftUI
import Carbon
import SQLite3

// MARK: - Global Hotkey Bridge (Carbon C-callback safe)
private var globalHotKeyHandler: (() -> Void)?

// MARK: - Model
enum ClipKind: String, Codable {
    case text
    case link
    case image
    case code
    case color
}

struct ClipEntry: Identifiable, Codable, Equatable {
    let id: UUID
    let hash: String
    let kind: ClipKind
    let content: String
    let preview: String
    let imageFilename: String?
    let imageWidth: Int?
    let imageHeight: Int?
    var pinned: Bool
    var copyCount: Int
    let createdAt: Date
    var lastCopiedAt: Date

    var searchable: String {
        "\(preview) \(content) \(kind.rawValue)".lowercased()
    }
}

// MARK: - Fast Store, Background NSPasteboard Watcher & Maccy SQLite Importer
final class ClipboardStore: ObservableObject {
    @Published var items: [ClipEntry] = []
    @Published var query: String = ""
    @Published var selectedIndex: Int = 0
    @Published var scrollTrigger: Int = 0
    @Published var selectedFilter: String = "all"
    @Published var maxHistory: Int = 500
    @Published var hotkeyMode: String = "opt_v" // "opt_v" or "cmd_shift_c"
    @Published var themeMode: String = UserDefaults.standard.string(forKey: "tempelsleman_theme_mode") ?? "system" // "system", "light", "dark"
    @Published var statusBanner: String? = nil

    private var lastKeyboardNavAt: Date = .distantPast

    func selectByKeyboard(_ index: Int) {
        lastKeyboardNavAt = Date()
        selectedIndex = index
        scrollTrigger &+= 1
    }

    func selectByHover(_ index: Int) {
        guard Date().timeIntervalSince(lastKeyboardNavAt) > 0.25 else { return }
        if selectedIndex != index {
            selectedIndex = index
        }
    }

    func cycleThemeMode() {
        switch themeMode {
        case "system": themeMode = "dark"
        case "dark": themeMode = "light"
        default: themeMode = "system"
        }
        UserDefaults.standard.set(themeMode, forKey: "tempelsleman_theme_mode")
        onThemePreferenceChanged?(themeMode)
    }

    private let pasteboard = NSPasteboard.general
    private var lastChangeCount: Int
    private var timer: Timer?
    private var bannerWorkItem: DispatchWorkItem?
    private var ignoreNextBoardChange = false

    private let appDir: URL
    private let imagesDir: URL
    private let historyURL: URL

    var onHotkeyPreferenceChanged: ((String) -> Void)?
    var onThemePreferenceChanged: ((String) -> Void)?

    init() {
        let fm = FileManager.default
        let support = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        self.appDir = support.appendingPathComponent("TempelSleman", isDirectory: true)
        self.imagesDir = appDir.appendingPathComponent("images", isDirectory: true)
        self.historyURL = appDir.appendingPathComponent("history.json")
        self.lastChangeCount = pasteboard.changeCount

        // Auto-migrate existing history from previous "Klip" or "SalamTempel" folder on first launch
        if !fm.fileExists(atPath: appDir.path) {
            for legacyName in ["SalamTempel", "Klip"] {
                let legacyDir = support.appendingPathComponent(legacyName, isDirectory: true)
                if fm.fileExists(atPath: legacyDir.path) {
                    try? fm.copyItem(at: legacyDir, to: appDir)
                    break
                }
            }
        }

        try? fm.createDirectory(at: imagesDir, withIntermediateDirectories: true)
        loadHistory()
        startPolling()
    }

    deinit {
        timer?.invalidate()
    }

    func showBanner(_ message: String) {
        bannerWorkItem?.cancel()
        statusBanner = message
        let work = DispatchWorkItem { [weak self] in
            self?.statusBanner = nil
        }
        bannerWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 4.5, execute: work)
    }

    var filteredItems: [ClipEntry] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()

        let byFilter = items.filter { item in
            switch selectedFilter {
            case "pinned": return item.pinned
            case "text": return !item.pinned && (item.kind == .text || item.kind == .code || item.kind == .color)
            case "link": return item.kind == .link
            case "image": return item.kind == .image
            default: return true
            }
        }

        let matched: [ClipEntry]
        if q.isEmpty {
            matched = byFilter
        } else {
            let tokens = q.split(separator: " ").map(String.init)
            matched = byFilter.filter { item in
                let hay = item.searchable
                if hay.contains(q) { return true }
                if tokens.count > 1 && tokens.allSatisfy({ hay.contains($0) }) { return true }
                var idx = hay.startIndex
                for ch in q {
                    guard let found = hay[idx...].firstIndex(of: ch) else { return false }
                    idx = hay.index(after: found)
                }
                return true
            }
        }

        return matched.sorted { a, b in
            return a.lastCopiedAt > b.lastCopiedAt
        }
    }

    func startPolling() {
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 0.4, repeats: true) { [weak self] _ in
            self?.checkPasteboard()
        }
        if let timer = timer {
            RunLoop.main.add(timer, forMode: .common)
        }
    }

    private func checkPasteboard() {
        let current = pasteboard.changeCount
        guard current != lastChangeCount else { return }
        lastChangeCount = current

        if ignoreNextBoardChange {
            ignoreNextBoardChange = false
            return
        }

        // 1. Check Image first (PNG / TIFF)
        if let imageData = pasteboard.data(forType: .png) ?? pasteboard.data(forType: .tiff),
           let nsImage = NSImage(data: imageData),
           let pngData = pngBytes(from: nsImage) {
            upsertImageData(
                pngData,
                width: Int(nsImage.size.width),
                height: Int(nsImage.size.height),
                title: nil,
                pinned: false,
                copyCount: 1,
                createdAt: Date(),
                lastCopiedAt: Date()
            )
            saveHistory()
            return
        }

        // 2. Check Text / Link / Code / Color
        if let str = pasteboard.string(forType: .string) {
            let trimmed = str.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty else { return }
            upsertText(
                str,
                pinned: false,
                copyCount: 1,
                createdAt: Date(),
                lastCopiedAt: Date()
            )
            saveHistory()
        }
    }

    @discardableResult
    private func upsertText(
        _ str: String,
        pinned: Bool,
        copyCount: Int,
        createdAt: Date,
        lastCopiedAt: Date
    ) -> Bool {
        let trimmed = str.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return false }

        let kind = classify(trimmed)
        let hash = fastHash(string: "\(kind.rawValue):\(str)")

        if let existingIdx = items.firstIndex(where: { $0.hash == hash }) {
            var existing = items.remove(at: existingIdx)
            existing.pinned = existing.pinned || pinned
            existing.lastCopiedAt = max(existing.lastCopiedAt, lastCopiedAt)
            existing.copyCount = max(existing.copyCount, copyCount)
            items.insert(existing, at: 0)
            return false
        }

        let preview = str
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .prefix(160)

        let entry = ClipEntry(
            id: UUID(),
            hash: hash,
            kind: kind,
            content: str,
            preview: String(preview),
            imageFilename: nil,
            imageWidth: nil,
            imageHeight: nil,
            pinned: pinned,
            copyCount: max(1, copyCount),
            createdAt: createdAt,
            lastCopiedAt: lastCopiedAt
        )
        insertAndTrim(entry)
        return true
    }

    @discardableResult
    private func upsertImageData(
        _ pngData: Data,
        width: Int,
        height: Int,
        title: String?,
        pinned: Bool,
        copyCount: Int,
        createdAt: Date,
        lastCopiedAt: Date
    ) -> Bool {
        let hash = fastHash(data: pngData)
        if let existingIdx = items.firstIndex(where: { $0.hash == hash }) {
            var existing = items.remove(at: existingIdx)
            existing.pinned = existing.pinned || pinned
            existing.lastCopiedAt = max(existing.lastCopiedAt, lastCopiedAt)
            existing.copyCount = max(existing.copyCount, copyCount)
            items.insert(existing, at: 0)
            return false
        }

        let filename = "\(UUID().uuidString).png"
        let fileURL = imagesDir.appendingPathComponent(filename)
        try? pngData.write(to: fileURL)

        let formatter = DateFormatter()
        formatter.dateFormat = "HH:mm:ss"
        let resolvedTitle: String
        if let t = title?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty {
            resolvedTitle = t
        } else {
            resolvedTitle = "Gambar (\(width)×\(height) · \(formatter.string(from: lastCopiedAt)))"
        }

        let entry = ClipEntry(
            id: UUID(),
            hash: hash,
            kind: .image,
            content: resolvedTitle,
            preview: resolvedTitle,
            imageFilename: filename,
            imageWidth: width,
            imageHeight: height,
            pinned: pinned,
            copyCount: max(1, copyCount),
            createdAt: createdAt,
            lastCopiedAt: lastCopiedAt
        )
        insertAndTrim(entry)
        return true
    }

    private func pngBytes(from nsImage: NSImage) -> Data? {
        guard let tiff = nsImage.tiffRepresentation,
              let bitmap = NSBitmapImageRep(data: tiff) else { return nil }
        return bitmap.representation(using: .png, properties: [:])
    }

    // MARK: - Maccy SQLite Importer (CoreData & SwiftData)
    func defaultMaccyCandidateURLs() -> [URL] {
        let home = FileManager.default.homeDirectoryForCurrentUser
        return [
            home.appendingPathComponent("Library/Containers/org.p0deje.Maccy/Data/Library/Application Support/Maccy/Storage.sqlite"),
            home.appendingPathComponent("Library/Application Support/Maccy/Storage.sqlite"),
            home.appendingPathComponent("Library/Containers/org.p0deje.Maccy/Data/Library/Application Support/Storage.sqlite"),
            home.appendingPathComponent("Library/Containers/org.p0deje.Maccy/Data/Library/Application Support/org.p0deje.Maccy/Storage.sqlite"),
            home.appendingPathComponent("Library/Application Support/org.p0deje.Maccy/Storage.sqlite"),
        ]
    }

    func findReadableMaccyDatabase() -> URL? {
        let fm = FileManager.default
        for url in defaultMaccyCandidateURLs() {
            if fm.fileExists(atPath: url.path) && fm.isReadableFile(atPath: url.path) {
                return url
            }
        }
        return nil
    }

    func importFromMaccyDatabase(at sourceURL: URL) -> (imported: Int, pinned: Int, error: String?) {
        let fm = FileManager.default
        let tempDir = fm.temporaryDirectory.appendingPathComponent("tempelsleman-maccy-import-\(UUID().uuidString)", isDirectory: true)
        do {
            try fm.createDirectory(at: tempDir, withIntermediateDirectories: true)
        } catch {
            return (0, 0, "Tidak dapat membuat folder sementara.")
        }
        defer { try? fm.removeItem(at: tempDir) }

        let tempDb = tempDir.appendingPathComponent("Storage.sqlite")
        do {
            try fm.copyItem(at: sourceURL, to: tempDb)
            // Copy WAL / SHM sidecar files if present so recent pins & items are included
            for suffix in ["-wal", "-shm"] {
                let sidecarSrc = URL(fileURLWithPath: sourceURL.path + suffix)
                let sidecarDst = URL(fileURLWithPath: tempDb.path + suffix)
                if fm.fileExists(atPath: sidecarSrc.path) {
                    try? fm.copyItem(at: sidecarSrc, to: sidecarDst)
                }
            }
        } catch {
            return (0, 0, "Izin baca file Maccy ditolak. Pilih Storage.sqlite secara manual.")
        }

        var db: OpaquePointer?
        guard sqlite3_open_v2(tempDb.path, &db, SQLITE_OPEN_READONLY, nil) == SQLITE_OK, let db = db else {
            return (0, 0, "File bukan database SQLite Maccy yang valid.")
        }
        defer { sqlite3_close(db) }

        // Inspect columns on ZHISTORYITEM safely across Maccy v0.x / v1.x / v2.x
        let itemCols = tableColumns(db: db, table: "ZHISTORYITEM")
        guard itemCols.contains("Z_PK") else {
            return (0, 0, "Tabel ZHISTORYITEM tidak ditemukan di file ini.")
        }

        let contentCols = tableColumns(db: db, table: "ZHISTORYITEMCONTENT")
        let hasContentTable = contentCols.contains("ZITEM") && contentCols.contains("ZTYPE") && contentCols.contains("ZVALUE")

        // Preload contents grouped by ZITEM
        var contentsByItem: [Int64: [(type: String, data: Data)]] = [:]
        if hasContentTable {
            var cStmt: OpaquePointer?
            if sqlite3_prepare_v2(db, "SELECT ZITEM, ZTYPE, ZVALUE FROM ZHISTORYITEMCONTENT", -1, &cStmt, nil) == SQLITE_OK {
                defer { sqlite3_finalize(cStmt) }
                while sqlite3_step(cStmt) == SQLITE_ROW {
                    let itemId = sqlite3_column_int64(cStmt, 0)
                    let typeStr: String
                    if let cText = sqlite3_column_text(cStmt, 1) {
                        typeStr = String(cString: cText)
                    } else {
                        typeStr = ""
                    }
                    let byteCount = Int(sqlite3_column_bytes(cStmt, 2))
                    if byteCount > 0, let blobPtr = sqlite3_column_blob(cStmt, 2) {
                        let data = Data(bytes: blobPtr, count: byteCount)
                        contentsByItem[itemId, default: []].append((typeStr, data))
                    }
                }
            }
        }

        let titleExpr = itemCols.contains("ZTITLE") ? "ZTITLE" : "NULL"
        let pinExpr = itemCols.contains("ZPIN") ? "ZPIN" : "NULL"
        let copiesExpr = itemCols.contains("ZNUMBEROFCOPIES") ? "ZNUMBEROFCOPIES" : "1"
        let firstExpr = itemCols.contains("ZFIRSTCOPIEDAT") ? "ZFIRSTCOPIEDAT" : "0"
        let lastExpr = itemCols.contains("ZLASTCOPIEDAT") ? "ZLASTCOPIEDAT" : "0"

        let sql = "SELECT Z_PK, \(titleExpr), \(pinExpr), \(copiesExpr), \(firstExpr), \(lastExpr) FROM ZHISTORYITEM ORDER BY \(lastExpr) ASC"
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else {
            return (0, 0, "Gagal membaca riwayat dari database Maccy.")
        }
        defer { sqlite3_finalize(stmt) }

        var importedTotal = 0
        var pinnedTotal = 0

        while sqlite3_step(stmt) == SQLITE_ROW {
            let pk = sqlite3_column_int64(stmt, 0)
            let title = sqlite3_column_text(stmt, 1).map { String(cString: $0) }
            let pinVal = sqlite3_column_text(stmt, 2).map { String(cString: $0) }?.trimmingCharacters(in: .whitespacesAndNewlines)
            let isPinned = !(pinVal?.isEmpty ?? true)
            let copies = max(1, Int(sqlite3_column_int(stmt, 3)))
            let firstSec = sqlite3_column_double(stmt, 4)
            let lastSec = sqlite3_column_double(stmt, 5)

            let createdAt = firstSec > 0 ? Date(timeIntervalSinceReferenceDate: firstSec) : Date()
            let lastCopiedAt = lastSec > 0 ? Date(timeIntervalSinceReferenceDate: lastSec) : createdAt

            let payloads = contentsByItem[pk] ?? []

            // 1. Try plain UTF-8 text or URL first
            let textTypes = ["public.utf8-plain-text", "public.url", "NSStringPboardType"]
            var extractedText: String? = nil
            for t in textTypes {
                if let match = payloads.first(where: { $0.type == t }),
                   let str = String(data: match.data, encoding: .utf8),
                   !str.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    extractedText = str
                    break
                }
            }

            // 2. Else try image payloads (PNG / TIFF / JPEG)
            let imageTypes = ["public.png", "public.tiff", "public.jpeg", "public.heic"]
            var importedRow = false

            if let text = extractedText {
                upsertText(
                    text,
                    pinned: isPinned,
                    copyCount: copies,
                    createdAt: createdAt,
                    lastCopiedAt: lastCopiedAt
                )
                importedRow = true
            } else if let imgMatch = payloads.first(where: { imageTypes.contains($0.type) }),
                      let nsImage = NSImage(data: imgMatch.data),
                      let pngData = pngBytes(from: nsImage) {
                upsertImageData(
                    pngData,
                    width: Int(nsImage.size.width),
                    height: Int(nsImage.size.height),
                    title: title,
                    pinned: isPinned,
                    copyCount: copies,
                    createdAt: createdAt,
                    lastCopiedAt: lastCopiedAt
                )
                importedRow = true
            } else if let fallbackTitle = title, !fallbackTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                upsertText(
                    fallbackTitle,
                    pinned: isPinned,
                    copyCount: copies,
                    createdAt: createdAt,
                    lastCopiedAt: lastCopiedAt
                )
                importedRow = true
            }

            if importedRow {
                importedTotal += 1
                if isPinned {
                    pinnedTotal += 1
                }
            }
        }

        items.sort { $0.lastCopiedAt > $1.lastCopiedAt }
        saveHistory()
        return (importedTotal, pinnedTotal, nil)
    }

    private func tableColumns(db: OpaquePointer, table: String) -> Set<String> {
        var cols = Set<String>()
        var stmt: OpaquePointer?
        if sqlite3_prepare_v2(db, "PRAGMA table_info(\(table))", -1, &stmt, nil) == SQLITE_OK {
            defer { sqlite3_finalize(stmt) }
            while sqlite3_step(stmt) == SQLITE_ROW {
                if let namePtr = sqlite3_column_text(stmt, 1) {
                    cols.insert(String(cString: namePtr).uppercased())
                }
            }
        }
        return cols
    }

    func copyToPasteboard(_ item: ClipEntry, plainTextOnly: Bool = false) {
        ignoreNextBoardChange = true
        pasteboard.clearContents()

        if item.kind == .image, let file = item.imageFilename, !plainTextOnly {
            let url = imagesDir.appendingPathComponent(file)
            if let img = NSImage(contentsOf: url) {
                pasteboard.writeObjects([img])
            } else {
                pasteboard.setString(item.content, forType: .string)
            }
        } else {
            pasteboard.setString(item.content, forType: .string)
        }

        lastChangeCount = pasteboard.changeCount

        if let idx = items.firstIndex(where: { $0.id == item.id }) {
            var updated = items.remove(at: idx)
            updated.lastCopiedAt = Date()
            updated.copyCount += 1
            items.insert(updated, at: 0)
            saveHistory()
        }
    }

    func togglePin(_ item: ClipEntry) {
        guard let idx = items.firstIndex(where: { $0.id == item.id }) else { return }
        items[idx].pinned.toggle()
        saveHistory()
    }

    func delete(_ item: ClipEntry) {
        if let file = item.imageFilename {
            try? FileManager.default.removeItem(at: imagesDir.appendingPathComponent(file))
        }
        items.removeAll { $0.id == item.id }
        saveHistory()
    }

    func clearUnpinned() {
        for item in items where !item.pinned {
            if let file = item.imageFilename {
                try? FileManager.default.removeItem(at: imagesDir.appendingPathComponent(file))
            }
        }
        items.removeAll { !$0.pinned }
        saveHistory()
    }

    func image(for item: ClipEntry) -> NSImage? {
        guard let file = item.imageFilename else { return nil }
        return NSImage(contentsOf: imagesDir.appendingPathComponent(file))
    }

    private func insertAndTrim(_ entry: ClipEntry) {
        items.insert(entry, at: 0)
        let pinned = items.filter { $0.pinned }
        var unpinned = items.filter { !$0.pinned }
        let allowed = max(0, maxHistory - pinned.count)
        if unpinned.count > allowed {
            let evicted = unpinned.suffix(from: allowed)
            for item in evicted {
                if let file = item.imageFilename {
                    try? FileManager.default.removeItem(at: imagesDir.appendingPathComponent(file))
                }
            }
            unpinned = Array(unpinned.prefix(allowed))
        }
        items = (pinned + unpinned).sorted { $0.lastCopiedAt > $1.lastCopiedAt }
    }

    private func classify(_ text: String) -> ClipKind {
        if text.hasPrefix("http://") || text.hasPrefix("https://"), URL(string: text) != nil {
            return .link
        }
        if text.range(of: "^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$", options: .regularExpression) != nil {
            return .color
        }
        let codePrefixes = ["import ", "const ", "let ", "func ", "class ", "git ", "npm ", "curl ", "SELECT "]
        if codePrefixes.contains(where: { text.hasPrefix($0) }) || text.contains("=> {") {
            return .code
        }
        return .text
    }

    private func fastHash(string: String) -> String {
        var h: UInt64 = 14695981039346656037
        for byte in string.utf8 {
            h ^= UInt64(byte)
            h = h &* 1099511628211
        }
        return String(h, radix: 36) + "-\(string.utf8.count)"
    }

    private func fastHash(data: Data) -> String {
        var h: UInt64 = 14695981039346656037
        let step = max(1, data.count / 1024)
        var i = 0
        while i < data.count {
            h ^= UInt64(data[i])
            h = h &* 1099511628211
            i += step
        }
        return "img-" + String(h, radix: 36) + "-\(data.count)"
    }

    private func loadHistory() {
        guard let data = try? Data(contentsOf: historyURL),
              let decoded = try? JSONDecoder().decode([ClipEntry].self, from: data) else {
            return
        }
        self.items = decoded
    }

    private func saveHistory() {
        let snapshot = self.items
        let url = self.historyURL
        DispatchQueue.global(qos: .utility).async {
            if let data = try? JSONEncoder().encode(snapshot) {
                try? data.write(to: url, options: .atomic)
            }
        }
    }
}

// MARK: - SwiftUI Menu Bar Popover View
struct PopoverView: View {
    @ObservedObject var store: ClipboardStore
    let onClose: () -> Void
    let onImportMaccy: () -> Void
    let onPreviewImage: (ClipEntry) -> Void
    let onQuit: () -> Void

    @FocusState private var searchFocused: Bool

    private let filters: [(id: String, label: String)] = [
        ("all", "Semua"),
        ("text", "Teks"),
        ("link", "Tautan"),
        ("image", "Gambar"),
        ("pinned", "Sematan"),
    ]

    var body: some View {
        let list = store.filteredItems

        VStack(spacing: 0) {
            // Search Bar
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass")
                    .foregroundColor(.secondary)
                    .font(.system(size: 13))
                TextField("Cari riwayat clipboard...", text: $store.query)
                    .textFieldStyle(.plain)
                    .font(.system(size: 13))
                    .focused($searchFocused)
                if !store.query.isEmpty {
                    Button(action: { store.query = "" }) {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundColor(.secondary)
                    }
                    .buttonStyle(.plain)
                }
                Button(action: { store.cycleThemeMode() }) {
                    Image(systemName: themeIconName)
                        .font(.system(size: 12))
                        .foregroundColor(.secondary)
                        .frame(width: 22, height: 22)
                }
                .buttonStyle(.plain)
                .help(themeHelpText)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)

            Divider()

            // Filter Strip
            HStack(spacing: 4) {
                ForEach(filters, id: \.id) { f in
                    Button(action: {
                        store.selectedFilter = f.id
                        store.selectedIndex = 0
                    }) {
                        Text(f.label)
                            .font(.system(size: 11, weight: .medium))
                            .padding(.horizontal, 8)
                            .padding(.vertical, 4)
                            .background(
                                store.selectedFilter == f.id
                                    ? Color.accentColor.opacity(0.16)
                                    : Color.clear
                            )
                            .foregroundColor(store.selectedFilter == f.id ? .accentColor : .secondary)
                            .cornerRadius(5)
                    }
                    .buttonStyle(.plain)
                }
                Spacer()
                Text("\(list.count)")
                    .font(.system(size: 11, design: .monospaced))
                    .foregroundColor(.secondary)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)

            // Status Banner (e.g. Maccy Import result)
            if let banner = store.statusBanner {
                Divider()
                HStack(spacing: 6) {
                    Image(systemName: "checkmark.circle.fill")
                        .font(.system(size: 11))
                        .foregroundColor(.accentColor)
                    Text(banner)
                        .font(.system(size: 11))
                        .lineLimit(2)
                    Spacer()
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(Color.accentColor.opacity(0.1))
            }

            Divider()

            // Clipboard List
            if list.isEmpty {
                VStack(spacing: 8) {
                    Spacer()
                    Text(store.query.isEmpty ? "Riwayat clipboard kosong" : "Tidak ditemukan hasil")
                        .font(.system(size: 13, weight: .medium))
                    Text("Salin teks, tautan, atau gambar di mana saja—atau impor sematan lama dari Maccy.")
                        .font(.system(size: 11))
                        .foregroundColor(.secondary)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 24)
                    if store.query.isEmpty {
                        Button("Impor dari Maccy") {
                            onImportMaccy()
                        }
                        .buttonStyle(.borderedProminent)
                        .controlSize(.small)
                        .padding(.top, 4)
                    }
                    Spacer()
                }
            } else {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(spacing: 1) {
                            ForEach(Array(list.enumerated()), id: \.element.id) { index, item in
                                ClipRowView(
                                    item: item,
                                    index: index,
                                    isSelected: index == store.selectedIndex,
                                    thumbnail: item.kind == .image ? store.image(for: item) : nil,
                                    onCopy: {
                                        store.copyToPasteboard(item)
                                        onClose()
                                    },
                                    onPreview: {
                                        onPreviewImage(item)
                                    },
                                    onPin: { store.togglePin(item) },
                                    onDelete: { store.delete(item) }
                                )
                                .id(item.id)
                                .contentShape(Rectangle())
                                .onHover { hovering in
                                    if hovering {
                                        store.selectByHover(index)
                                    }
                                }
                                .onTapGesture {
                                    store.selectedIndex = index
                                    if item.kind == .image {
                                        onPreviewImage(item)
                                    } else {
                                        store.copyToPasteboard(item)
                                        onClose()
                                    }
                                }
                            }
                        }
                        .padding(.vertical, 4)
                    }
                    .onChange(of: store.scrollTrigger) {
                        let idx = store.selectedIndex
                        if idx >= 0 && idx < list.count {
                            proxy.scrollTo(list[idx].id, anchor: .center)
                        }
                    }
                }
            }

            Divider()

            // Footer Actions
            HStack(spacing: 10) {
                Button("Impor Maccy") {
                    onImportMaccy()
                }
                .buttonStyle(.plain)
                .font(.system(size: 11, weight: .medium))
                .foregroundColor(.accentColor)

                Button("Bersihkan") {
                    store.clearUnpinned()
                }
                .buttonStyle(.plain)
                .font(.system(size: 11))
                .foregroundColor(.secondary)

                Button(store.hotkeyMode == "opt_v" ? "⌥V" : "⇧⌘C") {
                    store.hotkeyMode = store.hotkeyMode == "opt_v" ? "cmd_shift_c" : "opt_v"
                    store.onHotkeyPreferenceChanged?(store.hotkeyMode)
                }
                .buttonStyle(.plain)
                .font(.system(size: 11, design: .monospaced))
                .foregroundColor(.secondary)
                .help("Klik untuk ganti pintasan global antara ⌥V dan ⇧⌘C")

                Spacer()

                Text("↵ Salin · ⌘P Semat")
                    .font(.system(size: 10.5, design: .monospaced))
                    .foregroundColor(.secondary)

                Button("Keluar") {
                    onQuit()
                }
                .buttonStyle(.plain)
                .font(.system(size: 11, weight: .medium))
                .foregroundColor(.secondary)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
        }
        .frame(width: 392, height: 480)
        .onAppear {
            store.selectedIndex = 0
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
                searchFocused = true
            }
        }
    }

    private var themeIconName: String {
        switch store.themeMode {
        case "dark": return "moon.fill"
        case "light": return "sun.max.fill"
        default: return "circle.lefthalf.filled"
        }
    }

    private var themeHelpText: String {
        switch store.themeMode {
        case "dark": return "Tema: Gelap (klik untuk Mode Terang)"
        case "light": return "Tema: Terang (klik untuk Ikuti Sistem)"
        default: return "Tema: Ikuti Sistem (klik untuk Mode Gelap)"
        }
    }
}

struct ClipRowView: View {
    let item: ClipEntry
    let index: Int
    let isSelected: Bool
    let thumbnail: NSImage?
    let onCopy: () -> Void
    let onPreview: () -> Void
    let onPin: () -> Void
    let onDelete: () -> Void

    var body: some View {
        HStack(spacing: 9) {
            if let img = thumbnail {
                Image(nsImage: img)
                    .resizable()
                    .aspectRatio(contentMode: .fill)
                    .frame(width: 38, height: 26)
                    .clipped()
                    .cornerRadius(4)
                    .overlay(
                        RoundedRectangle(cornerRadius: 4)
                            .stroke(isSelected ? Color.white.opacity(0.45) : Color.primary.opacity(0.12), lineWidth: 0.75)
                    )
            } else {
                Image(systemName: iconName)
                    .font(.system(size: 12))
                    .foregroundColor(isSelected ? .white : .secondary)
                    .frame(width: 22)
            }

            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 4) {
                    Text(item.preview)
                        .font(.system(size: 12.5, weight: .medium))
                        .lineLimit(1)
                        .truncationMode(.tail)
                    if item.pinned {
                        Image(systemName: "pin.fill")
                            .font(.system(size: 9))
                            .foregroundColor(isSelected ? .white : .accentColor)
                    }
                }
                HStack(spacing: 4) {
                    Text(relativeTime(item.lastCopiedAt))
                    if item.kind == .image, let w = item.imageWidth, let h = item.imageHeight {
                        Text("· \(w)×\(h)")
                    }
                }
                .font(.system(size: 10.5))
                .foregroundColor(isSelected ? .white.opacity(0.8) : .secondary)
            }

            Spacer(minLength: 4)

            if isSelected {
                Button(action: onCopy) {
                    HStack(spacing: 4) {
                        Image(systemName: "doc.on.doc")
                            .font(.system(size: 11, weight: .semibold))
                        Text("Salin")
                            .font(.system(size: 12, weight: .semibold))
                    }
                    .foregroundColor(.accentColor)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 5)
                    .background(Color.white)
                    .cornerRadius(6)
                }
                .buttonStyle(.plain)
                .help(item.kind == .image ? "Salin gambar ini" : "Salin ke clipboard")
            } else {
                if item.kind == .image {
                    Image(systemName: "eye")
                        .font(.system(size: 11))
                        .foregroundColor(.secondary.opacity(0.75))
                }

                if index < 9 {
                    Text("⌘\(index + 1)")
                        .font(.system(size: 10.5, design: .monospaced))
                        .foregroundColor(.secondary)
                }
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(isSelected ? Color.accentColor : Color.clear)
        .foregroundColor(isSelected ? .white : .primary)
        .cornerRadius(6)
        .padding(.horizontal, 6)
        .contentShape(Rectangle())
        .help(item.kind == .image ? "Klik untuk pratinjau gambar (↵ untuk langsung salin)" : item.content)
        .contextMenu {
            if item.kind == .image {
                Button("Pratinjau Gambar", action: onPreview)
            }
            Button(item.kind == .image ? "Salin Gambar" : "Salin", action: onCopy)
            Button(item.pinned ? "Lepas Sematan" : "Sematkan", action: onPin)
            Divider()
            Button("Hapus", role: .destructive, action: onDelete)
        }
    }

    private var iconName: String {
        switch item.kind {
        case .link: return "link"
        case .image: return "photo"
        case .code: return "chevron.left.forwardslash.chevron.right"
        case .color: return "paintpalette"
        case .text: return "doc.text"
        }
    }

    private func relativeTime(_ date: Date) -> String {
        let sec = max(0, Int(Date().timeIntervalSince(date)))
        if sec < 10 { return "Baru saja" }
        if sec < 60 { return "\(sec) dtk lalu" }
        let min = sec / 60
        if min < 60 { return "\(min) mnt lalu" }
        let hr = min / 60
        if hr < 24 { return "\(hr) jam lalu" }
        return "\(hr / 24) hari lalu"
    }
}

// MARK: - Maccy-Style Side Image Preview Card (triggered on click, never on hover/scroll)
struct SideImagePreviewView: View {
    let item: ClipEntry
    let image: NSImage
    let panelWidth: CGFloat
    let panelHeight: CGFloat
    let onCopy: () -> Void
    let onSave: () -> Void
    let onClose: () -> Void

    // 0 = Pas (Fit), 1 = 100%, 2 = 150%, 3 = 200%, 4 = 300%
    @State private var zoomStep: Int = 0
    private let zoomFactors: [CGFloat] = [0.0, 1.0, 1.5, 2.0, 3.0]
    private let zoomLabels: [String] = ["Pas", "100%", "150%", "200%", "300%"]

    var body: some View {
        let viewportH = max(160, panelHeight - 53)
        let currentFactor = zoomFactors[zoomStep]

        VStack(spacing: 0) {
            ZStack {
                Color.black.opacity(0.22)
                if zoomStep == 0 {
                    Image(nsImage: image)
                        .resizable()
                        .aspectRatio(contentMode: .fit)
                        .padding(10)
                        .contentShape(Rectangle())
                        .onTapGesture {
                            zoomStep = 1
                        }
                        .help("Klik gambar untuk zoom 100%")
                } else {
                    ScrollView([.horizontal, .vertical]) {
                        Image(nsImage: image)
                            .resizable()
                            .frame(
                                width: max(1, image.size.width * currentFactor),
                                height: max(1, image.size.height * currentFactor)
                            )
                            .padding(12)
                            .contentShape(Rectangle())
                            .onTapGesture {
                                zoomStep = 0
                            }
                            .help("Klik gambar untuk kembali ke ukuran Pas")
                    }
                }
            }
            .frame(width: panelWidth, height: viewportH)

            Divider()

            HStack(spacing: 10) {
                Text("\(Int(image.size.width))×\(Int(image.size.height))")
                    .font(.system(size: 11, design: .monospaced))
                    .foregroundColor(.secondary)

                Divider()
                    .frame(height: 14)

                HStack(spacing: 5) {
                    Button(action: {
                        if zoomStep > 0 { zoomStep -= 1 }
                    }) {
                        Image(systemName: "minus.magnifyingglass")
                            .font(.system(size: 12))
                    }
                    .buttonStyle(.plain)
                    .disabled(zoomStep == 0)
                    .foregroundColor(zoomStep == 0 ? .secondary.opacity(0.4) : .primary)
                    .help("Perkecil")

                    Button(zoomLabels[zoomStep]) {
                        zoomStep = (zoomStep + 1) % zoomFactors.count
                    }
                    .buttonStyle(.plain)
                    .font(.system(size: 11, weight: .medium, design: .monospaced))
                    .frame(minWidth: 38)
                    .help("Ganti tingkat zoom")

                    Button(action: {
                        if zoomStep < zoomFactors.count - 1 { zoomStep += 1 }
                    }) {
                        Image(systemName: "plus.magnifyingglass")
                            .font(.system(size: 12))
                    }
                    .buttonStyle(.plain)
                    .disabled(zoomStep == zoomFactors.count - 1)
                    .foregroundColor(zoomStep == zoomFactors.count - 1 ? .secondary.opacity(0.4) : .primary)
                    .help("Perbesar")
                }

                Spacer()

                Button(action: onSave) {
                    Text("Simpan")
                        .font(.system(size: 12.5, weight: .medium))
                        .foregroundColor(.primary)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(Color.primary.opacity(0.08))
                        .cornerRadius(7)
                }
                .buttonStyle(.plain)

                Button(action: onCopy) {
                    HStack(spacing: 6) {
                        Image(systemName: "doc.on.doc.fill")
                            .font(.system(size: 12.5, weight: .semibold))
                        Text("Salin")
                            .font(.system(size: 13.5, weight: .semibold))
                    }
                    .foregroundColor(.white)
                    .padding(.horizontal, 18)
                    .padding(.vertical, 8)
                    .background(Color.accentColor)
                    .cornerRadius(8)
                }
                .buttonStyle(.plain)
                .help("Salin gambar ke clipboard (↵)")

                Button(action: onClose) {
                    Image(systemName: "xmark")
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundColor(.secondary)
                        .frame(width: 24, height: 24)
                }
                .buttonStyle(.plain)
                .help("Tutup pratinjau (Esc)")
            }
            .padding(.horizontal, 14)
            .frame(width: panelWidth, height: 52)
        }
        .frame(width: panelWidth, height: panelHeight)
        .background(.regularMaterial)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .stroke(Color.primary.opacity(0.16), lineWidth: 1)
        )
    }
}

// MARK: - Keyable Floating Panel (Fallback for Dual-Monitor / MacBook Notch Overflow)
final class KeyablePanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
}

// MARK: - AppDelegate (Menu Bar Status Item + Global Hotkey + Key Monitor + Maccy Side Preview)
final class AppDelegate: NSObject, NSApplicationDelegate, NSPopoverDelegate, NSWindowDelegate {
    private var statusItem: NSStatusItem!
    private var popover: NSPopover!
    private var floatingPanel: KeyablePanel?
    private var previewPanel: NSPanel?
    private var previewItem: ClipEntry?
    private let store = ClipboardStore()
    private var hotKeyRef: EventHotKeyRef?
    private var localKeyMonitor: Any?

    private var activeMainWindow: NSWindow? {
        if let panel = floatingPanel, panel.isVisible {
            return panel
        }
        if popover.isShown {
            return popover.contentViewController?.view.window
        }
        return nil
    }

    private var isMainUIShown: Bool {
        popover.isShown || (floatingPanel?.isVisible == true)
    }

    private func makeRootPopoverView() -> PopoverView {
        PopoverView(
            store: store,
            onClose: { [weak self] in self?.closePopover() },
            onImportMaccy: { [weak self] in self?.handleImportMaccy() },
            onPreviewImage: { [weak self] item in self?.toggleSideImagePreview(for: item) },
            onQuit: { NSApp.terminate(nil) }
        )
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        statusItem.autosaveName = "TempelSlemanStatusItem"
        if let button = statusItem.button {
            button.image = NSImage(systemSymbolName: "doc.on.clipboard", accessibilityDescription: "TempelSleman")
            button.action = #selector(togglePopover)
            button.target = self
        }

        popover = NSPopover()
        popover.delegate = self
        popover.behavior = .transient
        popover.animates = false
        popover.contentSize = NSSize(width: 392, height: 480)
        popover.contentViewController = NSHostingController(rootView: makeRootPopoverView())

        store.onHotkeyPreferenceChanged = { [weak self] mode in
            self?.registerGlobalHotKey(mode: mode)
        }
        store.onThemePreferenceChanged = { [weak self] mode in
            self?.applyTheme(mode: mode)
        }
        applyTheme(mode: store.themeMode)

        installCarbonHandler()
        registerGlobalHotKey(mode: store.hotkeyMode)
        installKeyboardMonitor()
    }

    private func resolvedAppearance(for mode: String) -> NSAppearance? {
        switch mode {
        case "dark": return NSAppearance(named: .darkAqua)
        case "light": return NSAppearance(named: .aqua)
        default: return nil
        }
    }

    private func applyTheme(mode: String) {
        let appearance = resolvedAppearance(for: mode)
        NSApp.appearance = appearance
        popover?.appearance = appearance
        floatingPanel?.appearance = appearance
        previewPanel?.appearance = appearance
    }

    func popoverDidClose(_ notification: Notification) {
        closeImagePreview()
    }

    func windowDidResignKey(_ notification: Notification) {
        guard let win = notification.object as? NSWindow, win === floatingPanel else { return }
        if previewPanel?.isKeyWindow == true { return }
        closePopover()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        toggleFromHotkey()
        return true
    }

    @objc private func togglePopover() {
        if isMainUIShown {
            closePopover()
        } else {
            openPopover()
        }
    }

    private func toggleFromHotkey() {
        if isMainUIShown {
            closePopover()
            return
        }

        let mouse = NSEvent.mouseLocation
        let cursorScreen = NSScreen.screens.first(where: { NSMouseInRect(mouse, $0.frame, false) }) ?? NSScreen.main

        if let targetScreen = cursorScreen {
            // Always open floating panel on the active workspace/monitor near cursor so it works
            // reliably across every Space, Full-Screen app, Chrome menu overflow, and MacBook notch.
            openFloatingPanel(on: targetScreen, near: mouse)
        } else {
            openPopover()
        }
    }

    private func openPopover() {
        closeFloatingPanelOnly()
        guard let button = statusItem.button else { return }
        store.selectedIndex = 0
        NSApp.activate(ignoringOtherApps: true)
        popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
        popover.contentViewController?.view.window?.acceptsMouseMovedEvents = true
    }

    private func openFloatingPanel(on screen: NSScreen, near mouse: NSPoint) {
        if popover.isShown {
            popover.performClose(nil)
        }
        closeImagePreview()
        store.selectedIndex = 0

        let panelW: CGFloat = 392
        let panelH: CGFloat = 480
        let visible = screen.visibleFrame

        var x = round(mouse.x - panelW / 2)
        var y = round(mouse.y - panelH + 28)
        x = max(visible.minX + 12, min(x, visible.maxX - panelW - 12))
        y = max(visible.minY + 12, min(y, visible.maxY - panelH - 12))

        let frame = NSRect(x: x, y: y, width: panelW, height: panelH)
        let panel: KeyablePanel
        if let existing = floatingPanel {
            panel = existing
        } else {
            let created = KeyablePanel(
                contentRect: frame,
                styleMask: [.borderless],
                backing: .buffered,
                defer: false
            )
            created.isOpaque = false
            created.backgroundColor = .clear
            created.hasShadow = true
            created.level = .floating
            created.isReleasedWhenClosed = false
            created.acceptsMouseMovedEvents = true
            created.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
            created.delegate = self

            let wrappedRoot = makeRootPopoverView()
                .background(.regularMaterial)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .stroke(Color.primary.opacity(0.16), lineWidth: 1)
                )
            let hosting = NSHostingController(rootView: wrappedRoot)
            hosting.preferredContentSize = NSSize(width: panelW, height: panelH)
            created.contentViewController = hosting
            floatingPanel = created
            panel = created
        }

        panel.appearance = resolvedAppearance(for: store.themeMode)
        panel.setFrame(frame, display: true)
        NSApp.activate(ignoringOtherApps: true)
        panel.makeKeyAndOrderFront(nil)
    }

    private func closeFloatingPanelOnly() {
        floatingPanel?.orderOut(nil)
    }

    private func closePopover() {
        closeImagePreview()
        closeFloatingPanelOnly()
        if popover.isShown {
            popover.performClose(nil)
        }
    }

    private func closeImagePreview() {
        if let panel = previewPanel {
            if let popWin = activeMainWindow {
                popWin.removeChildWindow(panel)
            } else if let popWin = popover.contentViewController?.view.window {
                popWin.removeChildWindow(panel)
            }
            floatingPanel?.removeChildWindow(panel)
            panel.orderOut(nil)
        }
        previewPanel = nil
        previewItem = nil
    }

    private func saveImageToDisk(_ image: NSImage, suggestedName: String) {
        closePopover()
        let savePanel = NSSavePanel()
        savePanel.title = "Simpan Gambar Clipboard"
        let clean = suggestedName
            .lowercased()
            .replacingOccurrences(of: "[^a-z0-9]+", with: "-", options: .regularExpression)
            .trimmingCharacters(in: CharacterSet(charactersIn: "-"))
        let baseName = clean.isEmpty ? "tempelsleman-gambar" : String(clean.prefix(36))
        savePanel.nameFieldStringValue = "\(baseName).png"

        NSApp.activate(ignoringOtherApps: true)
        guard savePanel.runModal() == .OK, let dst = savePanel.url else { return }
        if let tiff = image.tiffRepresentation,
           let rep = NSBitmapImageRep(data: tiff),
           let png = rep.representation(using: .png, properties: [:]) {
            try? png.write(to: dst, options: .atomic)
        }
    }

    private func toggleSideImagePreview(for item: ClipEntry) {
        // Clicking the same image again toggles the side preview off
        if previewItem?.id == item.id, previewPanel != nil {
            closeImagePreview()
            return
        }

        guard let img = store.image(for: item),
              let popWin = activeMainWindow else { return }

        closeImagePreview()

        let popFrame = popWin.frame
        let screenFrame = (popWin.screen ?? NSScreen.main)?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let gap: CGFloat = 8.0
        let spaceLeft = popFrame.minX - screenFrame.minX - gap - 12.0
        let spaceRight = screenFrame.maxX - popFrame.maxX - gap - 12.0
        let placeOnLeft = spaceLeft >= spaceRight
        let availableW = max(360.0, placeOnLeft ? spaceLeft : spaceRight)

        let maxW: CGFloat = min(820.0, availableW)
        let maxH: CGFloat = min(640.0, screenFrame.height - 36.0)
        let imgW = max(img.size.width, 260.0)
        let imgH = max(img.size.height, 180.0)
        let scale = min(1.0, min((maxW - 20.0) / imgW, (maxH - 62.0) / imgH))
        let winW = round(max(460.0, min(maxW, imgW * scale + 20.0)))
        let winH = round(max(320.0, min(maxH, imgH * scale + 62.0)))

        var x = placeOnLeft ? (popFrame.minX - winW - gap) : (popFrame.maxX + gap)
        if x < screenFrame.minX + 8.0 {
            x = screenFrame.minX + 8.0
        }
        if x + winW > screenFrame.maxX - 8.0 {
            x = max(screenFrame.minX + 8.0, screenFrame.maxX - winW - 8.0)
        }
        var y = popFrame.maxY - winH
        if y < screenFrame.minY + 10.0 {
            y = screenFrame.minY + 10.0
        }
        if y + winH > screenFrame.maxY - 8.0 {
            y = max(screenFrame.minY + 10.0, screenFrame.maxY - winH - 8.0)
        }

        let targetFrame = NSRect(x: x, y: y, width: winW, height: winH)
        let panel = NSPanel(
            contentRect: targetFrame,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.level = popWin.level
        panel.isReleasedWhenClosed = false
        panel.appearance = resolvedAppearance(for: store.themeMode)

        let hosting = NSHostingController(
            rootView: SideImagePreviewView(
                item: item,
                image: img,
                panelWidth: winW,
                panelHeight: winH,
                onCopy: { [weak self] in
                    self?.store.copyToPasteboard(item)
                    self?.closePopover()
                },
                onSave: { [weak self] in
                    self?.saveImageToDisk(img, suggestedName: item.preview)
                },
                onClose: { [weak self] in
                    self?.closeImagePreview()
                }
            )
        )
        hosting.preferredContentSize = NSSize(width: winW, height: winH)
        panel.contentViewController = hosting
        panel.setFrame(targetFrame, display: true)

        self.previewItem = item
        self.previewPanel = panel
        popWin.addChildWindow(panel, ordered: .above)
        panel.orderFront(nil)
    }

    private func handleImportMaccy() {
        // 1. Try automatic detection & direct import first
        if let autoURL = store.findReadableMaccyDatabase() {
            let result = store.importFromMaccyDatabase(at: autoURL)
            if result.error == nil {
                if result.imported > 0 {
                    store.showBanner("Berhasil impor \(result.imported) item (\(result.pinned) sematan) dari Maccy")
                } else {
                    store.showBanner("Database Maccy terbaca, tidak ada item baru")
                }
                return
            }
        }

        // 2. Fallback: Open native file picker pre-navigated to Maccy's database folder
        closePopover()
        let panel = NSOpenPanel()
        panel.title = "Impor Riwayat & Sematan dari Maccy"
        panel.message = "Pilih file Storage.sqlite di folder data Maccy Anda."
        panel.prompt = "Impor"
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        panel.showsHiddenFiles = true

        let fm = FileManager.default
        for candidate in store.defaultMaccyCandidateURLs() {
            let dir = candidate.deletingLastPathComponent()
            if fm.fileExists(atPath: dir.path) {
                panel.directoryURL = dir
                break
            }
        }

        NSApp.activate(ignoringOtherApps: true)
        let response = panel.runModal()
        toggleFromHotkey()

        guard response == .OK, let selectedURL = panel.url else { return }
        let result = store.importFromMaccyDatabase(at: selectedURL)
        if let err = result.error {
            store.showBanner(err)
        } else {
            store.showBanner("Berhasil impor \(result.imported) item (\(result.pinned) sematan) dari Maccy")
        }
    }

    private func installCarbonHandler() {
        globalHotKeyHandler = { [weak self] in
            self?.toggleFromHotkey()
        }
        var spec = EventTypeSpec(
            eventClass: OSType(kEventClassKeyboard),
            eventKind: UInt32(kEventHotKeyPressed)
        )
        InstallEventHandler(
            GetApplicationEventTarget(),
            { (_, _, _) -> OSStatus in
                DispatchQueue.main.async {
                    globalHotKeyHandler?()
                }
                return noErr
            },
            1,
            &spec,
            nil,
            nil
        )
    }

    private func registerGlobalHotKey(mode: String) {
        if let existing = hotKeyRef {
            UnregisterEventHotKey(existing)
            hotKeyRef = nil
        }

        let hotKeyID = EventHotKeyID(signature: OSType(0x4B4C4950), id: 1)
        let keyCode: UInt32 = mode == "opt_v" ? UInt32(kVK_ANSI_V) : UInt32(kVK_ANSI_C)
        let modifiers: UInt32 = mode == "opt_v" ? UInt32(optionKey) : UInt32(cmdKey | shiftKey)

        RegisterEventHotKey(keyCode, modifiers, hotKeyID, GetApplicationEventTarget(), 0, &hotKeyRef)
    }

    private func installKeyboardMonitor() {
        localKeyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            guard let self = self, self.isMainUIShown else { return event }
            let list = self.store.filteredItems

            // Escape -> close side preview first; second Escape closes popover
            if event.keyCode == 53 {
                if self.previewPanel != nil {
                    self.closeImagePreview()
                } else {
                    self.closePopover()
                }
                return nil
            }

            // Space when search is empty -> toggle side preview for selected image
            if event.keyCode == 49,
               self.store.query.isEmpty,
               self.store.selectedIndex >= 0,
               self.store.selectedIndex < list.count,
               list[self.store.selectedIndex].kind == .image {
                self.toggleSideImagePreview(for: list[self.store.selectedIndex])
                return nil
            }

            // Down Arrow
            if event.keyCode == 125, !list.isEmpty {
                self.store.selectByKeyboard((self.store.selectedIndex + 1) % list.count)
                return nil
            }

            // Up Arrow
            if event.keyCode == 126, !list.isEmpty {
                self.store.selectByKeyboard((self.store.selectedIndex - 1 + list.count) % list.count)
                return nil
            }

            // Enter / Return -> Copy & close popover + side preview
            if event.keyCode == 36, self.store.selectedIndex >= 0, self.store.selectedIndex < list.count {
                let plain = event.modifierFlags.contains(.shift)
                self.store.copyToPasteboard(list[self.store.selectedIndex], plainTextOnly: plain)
                self.closePopover()
                return nil
            }

            // Command shortcuts
            if event.modifierFlags.contains(.command) {
                if let chars = event.charactersIgnoringModifiers?.lowercased() {
                    if let num = Int(chars), num >= 1, num <= 9, num - 1 < list.count {
                        self.store.copyToPasteboard(list[num - 1])
                        self.closePopover()
                        return nil
                    }
                    if chars == "p", self.store.selectedIndex >= 0, self.store.selectedIndex < list.count {
                        self.store.togglePin(list[self.store.selectedIndex])
                        return nil
                    }
                    if chars == "y",
                       self.store.selectedIndex >= 0,
                       self.store.selectedIndex < list.count,
                       list[self.store.selectedIndex].kind == .image {
                        self.toggleSideImagePreview(for: list[self.store.selectedIndex])
                        return nil
                    }
                }
                if event.keyCode == 51, self.store.selectedIndex >= 0, self.store.selectedIndex < list.count {
                    let target = list[self.store.selectedIndex]
                    if self.previewItem?.id == target.id {
                        self.closeImagePreview()
                    }
                    self.store.delete(target)
                    self.store.selectedIndex = max(0, min(self.store.selectedIndex, list.count - 2))
                    return nil
                }
            }

            return event
        }
    }
}

// MARK: - Entry Point
let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
