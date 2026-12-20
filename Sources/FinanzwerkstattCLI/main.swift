import Foundation
import FinanzwerkstattCore
let arguments = Array(CommandLine.arguments.dropFirst())
do {
    #if DEBUG
    // Internal pipe for the isolated family trial. Never accepts a path from MCP.
    if arguments == ["demo-read"] || arguments == ["demo-save"] {
        let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
            .appendingPathComponent("Familientest")
        guard root.resolvingSymlinksInPath().path == root.path,
              try String(contentsOf: root.appendingPathComponent(".demo"), encoding: .utf8) == "FW-LOKAL-20261220" else {
            throw StoreError.invalid("Testordner fehlt.")
        }
        let store = try WorkingStore(root: root)
        let result: Any
        if arguments.first == "demo-read" {
            result = try store.get("working") ?? [:]
        } else {
            guard let record = try JSONSerialization.jsonObject(with: FileHandle.standardInput.readDataToEndOfFile()) as? [String: Any],
                  record["id"] as? String == "working" else { throw StoreError.invalid("Ungültige Eingabe.") }
            result = try store.put(record)
        }
        FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: result))
        exit(0)
    }
    #endif
    if arguments.first == "check", arguments.count == 2 {
        let problems = try WorkingStore.verify(URL(fileURLWithPath: arguments[1]))
        print(String(data: try JSONSerialization.data(withJSONObject: ["ok": problems.isEmpty, "problems": problems]), encoding: .utf8)!)
        exit(problems.isEmpty ? 0 : 1)
    } else if arguments.first == "list", arguments.count == 2 {
        let records = try WorkingStore(root: URL(fileURLWithPath: arguments[1])).all()
        print(String(data: try JSONSerialization.data(withJSONObject: records.map { ["id": $0["id"] ?? "", "bagPath": $0["bagPath"] ?? ""] }), encoding: .utf8)!)
    } else {
        print("Finanzwerkstatt\n  finanzwerkstatt list <Arbeitsordner>\n  finanzwerkstatt check <Kassettenordner>\nNur lesend. Fachliche Schreibaktionen folgen im MCP/Interop-Ausbau.")
        exit(arguments.isEmpty || arguments.first == "--help" ? 0 : 2)
    }
} catch { fputs("\(error.localizedDescription)\n", stderr); exit(1) }
