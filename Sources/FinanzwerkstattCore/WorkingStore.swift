import Foundation
import CryptoKit
import Cassette

public enum StoreError: Error, LocalizedError {
    case invalid(String)
    public var errorDescription: String? { if case let .invalid(message) = self { return message }; return nil }
}

/// Immutable generations plus an atomic pointer keep the previous complete BagIt after interruption.
/// Cloud metadata is outside the bag. The existing Budget serializer owns its domain files.
public final class WorkingStore: @unchecked Sendable {
    public let root: URL
    private let volume: String?
    private let fm = FileManager.default
    public init(root: URL) throws {
        var directory: ObjCBool = false
        guard fm.fileExists(atPath: root.path, isDirectory: &directory), directory.boolValue,
              fm.isWritableFile(atPath: root.path) else {
            throw StoreError.invalid("Ein vorhandener beschreibbarer lokaler Arbeitsordner ist erforderlich.")
        }
        self.root = root.resolvingSymlinksInPath()
        self.volume = try root.resourceValues(forKeys: [.volumeUUIDStringKey]).volumeUUIDString
    }
    private func validateRoot() throws {
        var directory: ObjCBool = false
        guard fm.fileExists(atPath: root.path, isDirectory: &directory), directory.boolValue,
              fm.isWritableFile(atPath: root.path),
              try root.resourceValues(forKeys: [.volumeUUIDStringKey]).volumeUUIDString == volume else {
            throw StoreError.invalid("Der gewählte Arbeitsordner fehlt oder liegt auf einem anderen Datenträger. Es wird kein Ersatz angelegt.")
        }
    }
    private func validID(_ id: String) -> Bool {
        id == "working" || (id.hasPrefix("backup-") && UUID(uuidString: String(id.dropFirst(7))) != nil)
    }
    private func pointer(_ id: String) throws -> URL {
        guard validID(id) else { throw StoreError.invalid("Ungültige lokale Kennung.") }
        return root.appendingPathComponent(".finanzwerkstatt/\(id).json")
    }
    private func current(_ id: String) throws -> [String: Any]? {
        try validateRoot()
        let path = try pointer(id)
        guard fm.fileExists(atPath: path.path) else { return nil }
        return try JSONSerialization.jsonObject(with: Data(contentsOf: path)) as? [String: Any]
    }
    public func get(_ id: String) throws -> [String: Any]? {
        guard var record = try current(id), let generation = record["generation"] as? String,
              UUID(uuidString: generation) != nil, let directory = record["directory"] as? [String: Any],
              let files = directory["files"] as? [[String: Any]] else {
            if try current(id) != nil { throw StoreError.invalid("Lokaler Speichervermerk beschädigt.") }
            return nil
        }
        let bag = root.appendingPathComponent("Stände/\(generation)/Haushalt.budget")
        let problems = try Cassette(at: bag).verify()
        guard problems.isEmpty else { throw StoreError.invalid(problems.joined(separator: "\n")) }
        var contents: [String: String] = [:]
        for file in files {
            guard let path = file["path"] as? String, safePath(path), let hash = file["sha256"] as? String else { throw StoreError.invalid("Ungültiger Pfad.") }
            let url = bag.appendingPathComponent(path)
            let attributes = try fm.attributesOfItem(atPath: url.path)
            guard attributes[.type] as? FileAttributeType == .typeRegular else { throw StoreError.invalid("Keine reguläre Datei.") }
            let bytes = try Data(contentsOf: url)
            guard digest(bytes) == hash else { throw StoreError.invalid("Die Prüfsumme der lokalen Datei stimmt nicht.") }
            contents[hash] = bytes.base64EncodedString()
        }
        record["contents"] = contents
        record["bagPath"] = bag.path
        return record
    }
    public func all() throws -> [[String: Any]] {
        try validateRoot()
        let folder = root.appendingPathComponent(".finanzwerkstatt")
        guard fm.fileExists(atPath: folder.path) else { return [] }
        return try fm.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "json" }.compactMap { try get($0.deletingPathExtension().lastPathComponent) }
    }
    public func put(_ input: [String: Any]) throws -> [String: Any] {
        try validateRoot()
        guard let id = input["id"] as? String, validID(id), let directory = input["directory"] as? [String: Any],
              directory["form"] as? String == "budget-files/1", let files = directory["files"] as? [[String: Any]],
              let contents = input["contents"] as? [String: String], !files.isEmpty else { throw StoreError.invalid("Ungültiger Speicherauftrag.") }
        // Cross-process flock also protects GUI against CLI or a second instance.
        let lockURL = root.appendingPathComponent(".finanzwerkstatt.lock")
        let fd = open(lockURL.path, O_CREAT | O_RDWR, S_IRUSR | S_IWUSR)
        guard fd >= 0 else { throw StoreError.invalid("Arbeitsordner nicht sperrbar.") }
        defer { flock(fd, LOCK_UN); close(fd) }
        guard flock(fd, LOCK_EX) == 0 else { throw StoreError.invalid("Arbeitsordner nicht sperrbar.") }
        let old = try current(id)
        if id == "working", old?["generation"] as? String != input["previous"] as? String {
            throw StoreError.invalid("Die Arbeitsfassung hat sich geändert. Eigene Fassung zuerst exportieren.")
        }
        if id != "working", old != nil { throw StoreError.invalid("Sicherung besteht schon.") }
        let generation = UUID().uuidString
        let stage = root.appendingPathComponent("Stände/\(generation)")
        let bag = stage.appendingPathComponent("Haushalt.budget")
        try fm.createDirectory(at: bag, withIntermediateDirectories: true)
        var names = Set<String>()
        do {
            for file in files {
                guard let path = file["path"] as? String, safePath(path), names.insert(path).inserted,
                      let hash = file["sha256"] as? String, let size = file["size"] as? Int,
                      let content = contents[hash], let bytes = Data(base64Encoded: content),
                      bytes.count == size, digest(bytes) == hash else { throw StoreError.invalid("Datei, Pfad oder Prüfsumme ungültig.") }
                let destination = bag.appendingPathComponent(path)
                try fm.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
                try bytes.write(to: destination, options: .atomic)
            }
            let problems = try Cassette(at: bag).verify()
            guard problems.isEmpty else { throw StoreError.invalid(problems.joined(separator: "\n")) }
            var record = input
            record.removeValue(forKey: "contents"); record.removeValue(forKey: "previous")
            record["generation"] = generation
            try fm.createDirectory(at: root.appendingPathComponent(".finanzwerkstatt"), withIntermediateDirectories: true)
            try JSONSerialization.data(withJSONObject: record, options: [.sortedKeys]).write(to: pointer(id), options: .atomic)
        } catch { try? fm.removeItem(at: stage); throw error }
        return ["generation": generation, "bagPath": bag.path]
    }
    public static func verify(_ url: URL) throws -> [String] { try Cassette(at: url).verify() }
    private func digest(_ bytes: Data) -> String { SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined() }
    private func safePath(_ path: String) -> Bool {
        let parts = path.split(separator: "/", omittingEmptySubsequences: false)
        return !parts.contains(where: { $0.isEmpty || $0 == "." || $0 == ".." })
            && !path.contains("\\") && !path.contains(":") && !path.unicodeScalars.contains(where: { $0.value < 32 })
            && (path.hasPrefix("data/") || ["bagit.txt", "bag-info.txt", "manifest-sha256.txt", "tagmanifest-sha256.txt", "README.md"].contains(path))
    }
}
