import CryptoKit
import Foundation
import JavaScriptCore

typealias Fields = [String: Any]
struct FinanceError: LocalizedError {
  let message: String
  init(_ message: String) { self.message = message }
  var errorDescription: String? { message }
}

func jsonText(_ value: Any) throws -> String {
  String(
    decoding: try JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]),
    as: UTF8.self)
}

final class Engine {
  private let context: JSContext
  let card: String
  init() throws {
    guard let js = JSContext(), let bin = Bundle.main.executableURL else {
      throw FinanceError("JavaScriptCore fehlt.")
    }
    context = js
    let dir = bin.resolvingSymlinksInPath().deletingLastPathComponent()
      .deletingLastPathComponent().appendingPathComponent("Resources")
    card = try String(contentsOf: dir.appendingPathComponent("Finance.html"), encoding: .utf8)
    let source = try String(contentsOf: dir.appendingPathComponent("Finance.js"), encoding: .utf8)
    let encode: @convention(block) (String) -> String = { Data($0.utf8).base64EncodedString() }
    let decode: @convention(block) (String, Bool) -> String? = { encoded, strict in
      guard let data = Data(base64Encoded: encoded) else { return nil }
      return strict ? String(data: data, encoding: .utf8) : String(decoding: data, as: UTF8.self)
    }
    // Each JS code unit carries one byte. Avoid Foundation Latin-1 transcoding.
    let pack: @convention(block) (String) -> String = {
      Data($0.utf16.map { UInt8(truncatingIfNeeded: $0) }).base64EncodedString()
    }
    let unpack: @convention(block) (String) -> String? = { value in
      guard let data = Data(base64Encoded: value) else { return nil }
      return String(decoding: data.map(UInt16.init), as: UTF16.self)
    }
    let hash: @convention(block) (String) -> String = { encoded in
      guard let data = Data(base64Encoded: encoded) else { return "" }
      return Data(SHA256.hash(data: data)).base64EncodedString()
    }
    js.setObject(encode, forKeyedSubscript: "nativeEncode" as NSString)
    js.setObject(decode, forKeyedSubscript: "nativeDecode" as NSString)
    js.setObject(pack, forKeyedSubscript: "nativePack" as NSString)
    js.setObject(unpack, forKeyedSubscript: "nativeUnpack" as NSString)
    js.setObject(hash, forKeyedSubscript: "nativeHash" as NSString)
    js.evaluateScript(source)
    guard js.exception == nil else { throw FinanceError("Fachmodul konnte nicht geladen werden.") }
  }

  func call(_ input: Fields) throws -> Fields {
    // All promises resolve inside this context. No network or file bridge is installed.
    context.evaluateScript("globalThis.answer=null")
    defer {
      context.evaluateScript("globalThis.answer=null")
      JSGarbageCollect(context.jsGlobalContextRef)
    }
    context.objectForKeyedSubscript("finance")?.call(withArguments: [try jsonText(input)])
    guard context.exception == nil, let value = context.objectForKeyedSubscript("answer"),
      value.isString,
      let raw = value.toString(),
      let result = try JSONSerialization.jsonObject(with: Data(raw.utf8)) as? Fields
    else { throw FinanceError("Fachmodul ohne gültige Antwort.") }
    if let message = result["error"] as? String { throw FinanceError(message) }
    return result
  }
}
