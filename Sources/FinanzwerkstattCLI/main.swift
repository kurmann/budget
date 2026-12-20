import FinanzwerkstattCore
import Foundation

let arguments = Array(CommandLine.arguments.dropFirst())
do {
  if arguments.first == "mcp" {
    umask(0o077)
    try await MCP(arguments).run()
  } else if arguments.first == "household-id", arguments.count == 2 {
    let store = try WorkingStore(root: URL(fileURLWithPath: arguments[1]))
    guard let record = try store.get("working"),
      let directory = record["directory"] as? Fields,
      let files = directory["files"] as? [Fields],
      let hash = files.first(where: { $0["path"] as? String == "data/budget.json" })?["sha256"]
        as? String,
      let contents = record["contents"] as? [String: String], let encoded = contents[hash],
      let bytes = Data(base64Encoded: encoded),
      let header = try JSONSerialization.jsonObject(with: bytes) as? Fields,
      let id = header["id"] as? String,
      id.range(of: "^[0-9A-Za-z][0-9A-Za-z-]{7,63}$", options: .regularExpression) != nil
    else { throw FinanceError("Kein gültiger Haushalt.") }
    print(id)
  } else if arguments.first == "check", arguments.count == 2 {
    let problems = try WorkingStore.verify(URL(fileURLWithPath: arguments[1]))
    print(
      String(
        data: try JSONSerialization.data(withJSONObject: [
          "ok": problems.isEmpty, "problems": problems,
        ]), encoding: .utf8)!)
    exit(problems.isEmpty ? 0 : 1)
  } else if arguments.first == "list", arguments.count == 2 {
    let records = try WorkingStore(root: URL(fileURLWithPath: arguments[1])).all()
    print(
      String(
        data: try JSONSerialization.data(
          withJSONObject: records.map { ["id": $0["id"] ?? "", "bagPath": $0["bagPath"] ?? ""] }),
        encoding: .utf8)!)
  } else {
    print(
      "Finanzwerkstatt\n  finanzwerkstatt list <Arbeitsordner>\n  finanzwerkstatt check <Kassettenordner>\n  finanzwerkstatt household-id <Arbeitsordner>\n  finanzwerkstatt mcp --workspace /Arbeitsordner --household ID [--allow-write]\nMCP über stdio. Standardmässig nur lesend. Nur für vertrauenswürdige lokale Clients."
    )
    exit(arguments.isEmpty || arguments.first == "--help" ? 0 : 2)
  }
} catch {
  fputs("\(error.localizedDescription)\n", stderr)
  exit(1)
}
