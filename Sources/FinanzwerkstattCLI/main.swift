import Foundation
import FinanzwerkstattCore
let arguments = Array(CommandLine.arguments.dropFirst())
do {
    if arguments.first == "check", arguments.count == 2 {
        let problems = try WorkingStore.verify(URL(fileURLWithPath: arguments[1]))
        print(String(data: try JSONSerialization.data(withJSONObject: ["ok": problems.isEmpty, "problems": problems]), encoding: .utf8)!)
        exit(problems.isEmpty ? 0 : 1)
    } else if arguments.first == "list", arguments.count == 2 {
        let records = try WorkingStore(root: URL(fileURLWithPath: arguments[1])).all()
        print(String(data: try JSONSerialization.data(withJSONObject: records.map { ["id": $0["id"] ?? "", "bagPath": $0["bagPath"] ?? ""] }), encoding: .utf8)!)
    } else {
        print("Finanzwerkstatt-Prototyp\n  finanzwerkstatt list <Arbeitsordner>\n  finanzwerkstatt check <Kassettenordner>\nNur lesend. Fachliche Schreibaktionen folgen im MCP/Interop-Ausbau.")
        exit(arguments.isEmpty || arguments.first == "--help" ? 0 : 2)
    }
} catch { fputs("\(error.localizedDescription)\n", stderr); exit(1) }
