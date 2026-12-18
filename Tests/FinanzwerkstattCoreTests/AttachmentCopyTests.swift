import Foundation
import Testing
@testable import FinanzwerkstattCore

@Test func viewerCopyIsPrivateAndDoesNotTrustTheOriginalName() throws {
    let bytes = Data("%PDF-1.7\n".utf8)
    let url = try AttachmentCopy.create(bytes: bytes, name: "../../danger.app", ext: "pdf")
    let parent = url.deletingLastPathComponent()
    defer { try? FileManager.default.removeItem(at: parent) }
    #expect(parent.lastPathComponent.hasPrefix("Finanzwerkstatt-"))
    #expect(url.lastPathComponent == "danger.pdf")
    #expect(try Data(contentsOf: url) == bytes)
    let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
    #expect(attributes[.posixPermissions] as? Int == 0o400)
}

@Test func viewerRejectsUnknownOrDisguisedFiles() throws {
    for ext in ["command", "html", "../pdf", "png", "pdf"] {
        #expect(throws: StoreError.self) {
            try AttachmentCopy.create(bytes: Data("<html>".utf8), name: "Beleg", ext: ext)
        }
    }
}
