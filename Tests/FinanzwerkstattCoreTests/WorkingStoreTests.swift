import Foundation
import Testing
@testable import FinanzwerkstattCore

private func fixture() throws -> [String: Any] {
    let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    let pipe = Pipe(); let process = Process()
    process.executableURL = URL(fileURLWithPath: "/usr/bin/env")
    process.arguments = ["node", root.appendingPathComponent("tools/make-native-fixture.mjs").path]
    process.standardOutput = pipe
    try process.run()
    let bytes = pipe.fileHandleForReading.readDataToEndOfFile()
    process.waitUntilExit()
    #expect(process.terminationStatus == 0)
    return try JSONSerialization.jsonObject(with: bytes) as! [String: Any]
}
private func temporary() throws -> URL {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
    return root
}
@Test func persistedBagSurvivesReopeningAndRejectsStaleWriter() throws {
    let root = try temporary(); defer { try? FileManager.default.removeItem(at: root) }
    let first = try WorkingStore(root: root)
    var input = try fixture()
    let saved = try first.put(input)
    let reopened = try WorkingStore(root: root)
    let recovered = try reopened.get("working")
    let read = try #require(recovered)
    #expect(read["operation"] as? String == input["operation"] as? String)
    let bag = URL(fileURLWithPath: try #require(saved["bagPath"] as? String))
    #expect(try WorkingStore.verify(bag).isEmpty)
    #expect(throws: (any Error).self) { try reopened.put(input) }
    input["previous"] = saved["generation"]
    _ = try reopened.put(input)
    #expect(FileManager.default.fileExists(atPath: bag.appendingPathComponent("bagit.txt").path))
}
@Test func failedWriteKeepsPreviousGenerationAndDetectsTampering() throws {
    let root = try temporary(); defer { try? FileManager.default.removeItem(at: root) }
    let store = try WorkingStore(root: root)
    var input = try fixture(); let saved = try store.put(input)
    input["previous"] = saved["generation"]
    input["contents"] = [String: String]()
    #expect(throws: (any Error).self) { try store.put(input) }
    #expect(try store.get("working")?["generation"] as? String == saved["generation"] as? String)
    let path = URL(fileURLWithPath: try #require(saved["bagPath"] as? String)).appendingPathComponent("data/journal.jsonl")
    try Data("manipuliert".utf8).write(to: path)
    #expect(throws: (any Error).self) { try store.get("working") }
}
@Test func invalidPathAndMissingWorkplaceRejected() throws {
    let root = try temporary(); defer { try? FileManager.default.removeItem(at: root) }
    var input = try fixture(); var directory = input["directory"] as! [String: Any]
    var files = directory["files"] as! [[String: Any]]; files[0]["path"] = "../escape"
    directory["files"] = files; input["directory"] = directory
    let store = try WorkingStore(root: root)
    #expect(throws: (any Error).self) { try store.put(input) }
    #expect(try store.get("working") == nil)
    #expect(throws: (any Error).self) { try WorkingStore(root: root.appendingPathComponent("missing")) }
}
@Test func disappearedWorkplaceIsNeverRecreated() throws {
    let root = try temporary()
    let store = try WorkingStore(root: root)
    let input = try fixture()
    try FileManager.default.removeItem(at: root)
    #expect(throws: (any Error).self) { try store.put(input) }
    #expect(!FileManager.default.fileExists(atPath: root.path))
}
