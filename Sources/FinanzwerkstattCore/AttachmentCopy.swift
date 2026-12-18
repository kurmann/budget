import Foundation
import ImageIO
import UniformTypeIdentifiers

/// Give external viewers a private, disposable copy. Never expose a writable BagIt path.
public enum AttachmentCopy {
    public static func create(bytes: Data, name: String, ext: String) throws -> URL {
        let images = ["png", "jpg", "jpeg", "webp", "gif", "avif", "heic", "heif", "tif", "tiff", "bmp"]
        if ext == "pdf" {
            guard bytes.starts(with: Data("%PDF-".utf8)) else { throw StoreError.invalid("Ungültiger PDF-Beleg.") }
        } else {
            guard images.contains(ext), let expected = UTType(filenameExtension: ext),
                  let source = CGImageSourceCreateWithData(bytes as CFData, nil),
                  let type = CGImageSourceGetType(source), let actual = UTType(type as String),
                  actual.conforms(to: expected), CGImageSourceGetCount(source) > 0
            else { throw StoreError.invalid("Der Beleg ist kein lesbares Bild des angegebenen Typs.") }
        }
        let fm = FileManager.default
        let directory = fm.temporaryDirectory.appendingPathComponent("Finanzwerkstatt-" + UUID().uuidString, isDirectory: true)
        try fm.createDirectory(at: directory, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        let base = (name as NSString).deletingPathExtension
        let safe = base.unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) || " -_".unicodeScalars.contains($0) }
        let stem = String(String.UnicodeScalarView(safe.prefix(48))).trimmingCharacters(in: .whitespaces)
        let file = directory.appendingPathComponent(stem.isEmpty ? "Beleg" : stem).appendingPathExtension(ext)
        do {
            try bytes.write(to: file, options: .withoutOverwriting)
            try fm.setAttributes([.posixPermissions: 0o400], ofItemAtPath: file.path)
            return file
        } catch {
            try? fm.removeItem(at: directory)
            throw error
        }
    }
}
