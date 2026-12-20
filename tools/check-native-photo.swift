// Exercise ImageIO and JavaScriptCore without an upload, network or a real workspace.
// Compile with Engine.swift and Photo.swift, next to the packaged resource directory.
import Foundation

@main struct PhotoTest {
  static func main() throws {
    let data = try Data(contentsOf: URL(fileURLWithPath: "icons/favicon.png"))
    let photo = try Photo.validated(data)
    precondition((try? Photo.validated(Data("kein Bild".utf8))) == nil)
    let input = FileHandle.standardInput.readDataToEndOfFile()
    let record = try JSONSerialization.jsonObject(with: input) as! Fields
    let engine = try Engine()
    var call: Fields = [
      "record": record, "household": "01BEISP1ELBUDGET0000000000", "name": "prepare_expense",
      "args": ["amountMinor": 1234, "what": "Quittung", "pot": "Ferien", "date": "2026-12-20"]
        as Fields,
      "photo": photo,
    ]
    let output = try engine.call(call)
    let update = output["update"] as! Fields
    let contents = update["contents"] as! [String: String]
    precondition(contents.values.contains(data.base64EncodedString()))
    call["record"] = update
    call["args"] =
      ["amountMinor": 1234, "what": "Quittung neu", "pot": "Ferien", "date": "2026-12-21"] as Fields
    do {
      _ = try engine.call(call)
      fatalError("Beleg doppelt zugelassen")
    } catch let error as FinanceError {
      precondition(error.message.contains("bereits"))
    }
    print("Belegbild, Originalbytes und erneute Einreichung OK")
  }
}
