import Foundation
import ImageIO
import UniformTypeIdentifiers

/// Only short-lived ChatGPT file references. No local paths, cookies or redirects.
final class Photo: NSObject, URLSessionTaskDelegate {
  func urlSession(
    _ session: URLSession, task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void
  ) {
    completionHandler(nil)
  }

  static func read(_ file: [String: String]) async throws -> [String: String] {
    guard let id = file["file_id"], !id.isEmpty,
      let raw = file["download_url"], let url = URL(string: raw),
      url.scheme == "https", url.port == nil, url.user == nil, url.password == nil,
      let host = url.host?.lowercased(),
      host == "files.openai.com" || host.hasSuffix(".oaiusercontent.com")
    else { throw FinanceError("Nur direkt angehängte ChatGPT-Belege sind zugelassen.") }
    let config = URLSessionConfiguration.ephemeral
    config.httpCookieStorage = nil
    config.urlCredentialStorage = nil
    config.urlCache = nil
    config.timeoutIntervalForResource = 20
    let session = URLSession(configuration: config, delegate: Photo(), delegateQueue: nil)
    defer { session.invalidateAndCancel() }
    let (stream, response) = try await session.bytes(from: url)
    let limit = 8 * 1024 * 1024
    guard (response as? HTTPURLResponse)?.statusCode == 200, response.expectedContentLength <= limit
    else { throw FinanceError("Beleg nicht verfügbar oder grösser als 8 MiB.") }
    var data = Data()
    for try await byte in stream {
      guard data.count < limit else { throw FinanceError("Beleg grösser als 8 MiB.") }
      data.append(byte)
    }
    return try validated(data)
  }

  static func validated(_ data: Data) throws -> [String: String] {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let type = CGImageSourceGetType(source) as String?,
      [UTType.jpeg.identifier, UTType.png.identifier].contains(type),
      CGImageSourceGetStatus(source) == .statusComplete,
      let info = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any],
      let w = info[kCGImagePropertyPixelWidth as String] as? Int,
      let h = info[kCGImagePropertyPixelHeight as String] as? Int,
      w > 0, h > 0, w <= 50_000_000 / h
    else { throw FinanceError("Bitte ein gültiges JPEG oder PNG bis 50 Megapixel anhängen.") }
    return [
      "name": type == UTType.jpeg.identifier ? "Beleg.jpg" : "Beleg.png",
      "base64": data.base64EncodedString(),
    ]
  }
}
