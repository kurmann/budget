import AuthenticationServices
import SwiftUI
import WebKit
import CryptoKit
import FinanzwerkstattCore

@main struct FinanzwerkstattApp: App {
    @NSApplicationDelegateAdaptor(Lifecycle.self) var lifecycle
    var body: some Scene {
        Window("Finanzwerkstatt", id: "haushalt") {
            VStack(spacing: 0) {
                BudgetView()
                HStack {
                    #if DEBUG
                    Text("Testbau \(Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "") · FW-AUSGABEN-20261218")
                        .foregroundStyle(.orange)
                    #else
                    Text("Version " + (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "") + " beta").foregroundStyle(.secondary)
                    #endif
                    Spacer()
                    Text("BagIt auf diesem Mac").foregroundStyle(.secondary)
                }.font(.caption).padding(8)
            }.frame(minWidth: 920, minHeight: 640)
            .toolbar {
                ToolbarItem {
                    Menu {
                        Button("Kassette exportieren…", systemImage: "square.and.arrow.up") { Lifecycle.run("save-as") }
                        Button("Arbeitsordner und Abgleich…", systemImage: "arrow.triangle.2.circlepath") { Lifecycle.run("sync") }
                        Divider()
                        Button("Kassette öffnen…", systemImage: "folder") { Lifecycle.run("open") }
                        Button("Neues Budget", systemImage: "doc.badge.plus") { Lifecycle.run("new") }
                        Button("Beispiel laden") { Lifecycle.run("example") }
                        Divider()
                        Menu("Darstellung") {
                            Button("System") { Lifecycle.run("auto") }
                            Button("Hell") { Lifecycle.run("light") }
                            Button("Dunkel") { Lifecycle.run("dark") }
                        }
                    } label: { Label("Weitere Aktionen", systemImage: "ellipsis.circle") }
                    .help("Kassette, Abgleich und Darstellung")
                }
            }
        }
    }
}

@MainActor final class Lifecycle: NSObject, NSApplicationDelegate {
    static weak var web: WKWebView?
    static var viewerCopies: [URL] = []
    func applicationWillTerminate(_ notification: Notification) {
        for file in Self.viewerCopies {
            try? FileManager.default.removeItem(at: file)
            // Remove only empty directories. A viewer may have saved a separate file.
            _ = rmdir(file.deletingLastPathComponent().path)
        }
    }
    static func run(_ action: String) {
        web?.callAsyncJavaScript("globalThis.budgetAction?.(action)", arguments: ["action": action], in: nil, in: .page) { _ in }
    }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard let web = Self.web else { return .terminateNow }
        web.evaluateJavaScript("globalThis.budgetCanClose?.() ?? true") { value, _ in
            if value as? Bool == true { sender.reply(toApplicationShouldTerminate: true); return }
            let alert = NSAlert()
            alert.messageText = "Änderungen noch nicht gespeichert"
            alert.informativeText = "Warte auf die lokale Sicherung oder exportiere die Vorschau über das Menü oben rechts."
            alert.runModal()
            sender.reply(toApplicationShouldTerminate: false)
        }
        return .terminateLater
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

struct BudgetView: NSViewRepresentable {
    func makeCoordinator() -> Bridge { Bridge() }
    func makeNSView(context: Context) -> WKWebView {
        let controller = WKUserContentController()
        controller.add(context.coordinator, name: "budget")
        controller.addUserScript(WKUserScript(source: """
        (() => {
          let serial = Promise.resolve();
          let next = 0;
          const pending = new Map();
          globalThis.budgetNativeResponse = (id, value, error) => {
            const item = pending.get(id); if (!item) return;
            pending.delete(id); error ? item.reject(new Error(error)) : item.resolve(value);
          };
          globalThis.budgetNative = {
            request(method, value) { return new Promise((resolve, reject) => {
              const id = ++next; pending.set(id, { resolve, reject });
              webkit.messageHandlers.budget.postMessage({ id, method, value });
            }); },
            lock(job) { const result = serial.then(job); serial = result.catch(() => {}); return result; }
          };
          if (!crypto.randomUUID) crypto.randomUUID = () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (Number(c) ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> Number(c) / 4).toString(16));
          window.addEventListener('error', event => {
            const message = event.message || event.target?.src || 'Unbekannter Ladefehler';
            webkit.messageHandlers.budget.postMessage({ id: 0, method: 'diagnostic', value: { message } });
          }, true);
        })();
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let configuration = WKWebViewConfiguration()
        configuration.userContentController = controller
        configuration.setURLSchemeHandler(context.coordinator, forURLScheme: "finanzwerkstatt")
        let web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        Lifecycle.web = web
        context.coordinator.web = web
        web.load(URLRequest(url: URL(string: "finanzwerkstatt://app/index.html")!))
        return web
    }
    func updateNSView(_ nsView: WKWebView, context: Context) {}
}

@MainActor final class Bridge: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate, WKURLSchemeHandler, NSWindowDelegate, ASWebAuthenticationPresentationContextProviding {
    private var authentication: ASWebAuthenticationSession?
    private var anchor: NSWindow?
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        anchor ?? ASPresentationAnchor()
    }

    private func authenticate(_ id: Int, challenge: String) throws {
        guard authentication == nil, let window = web?.window,
              challenge.range(of: "^[A-Za-z0-9_-]{20,256}$", options: .regularExpression) != nil
        else { throw StoreError.invalid("Anmeldung derzeit nicht möglich.") }
        let state = UUID().uuidString
        let scheme = "swiss.kurmann.finanzwerkstatt.auth"
        let start = URL(string: "https://finanzen.kurmann.swiss/#mac?state=\(state)&challenge=\(challenge)")!
        let session = ASWebAuthenticationSession(url: start, callbackURLScheme: scheme) { [weak self] url, _ in
            Task { @MainActor in
                guard let self else { return }
                self.authentication = nil
                self.anchor = nil
                guard let url, url.scheme == scheme, url.host == "passkey", url.path == "/",
                      let fragment = url.fragment,
                      let items = URLComponents(string: "?" + fragment)?.queryItems,
                      items.first(where: { $0.name == "state" })?.value == state,
                      let text = items.first(where: { $0.name == "assertion" })?.value,
                      let assertion = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any]
                else { self.reply(id, NSNull(), "Anmeldung abgebrochen oder ungültige Antwort."); return }
                self.reply(id, assertion)
            }
        }
        anchor = window
        authentication = session
        session.presentationContextProvider = self
        if !session.start() {
            authentication = nil
            anchor = nil
            throw StoreError.invalid("Anmeldefenster konnte nicht geöffnet werden.")
        }
    }

    weak var web: WKWebView?
    let queue = DispatchQueue(label: "swiss.kurmann.Finanzwerkstatt.store", qos: .userInitiated)
    var store: WorkingStore?
    var closing = false
    override init() {
        super.init()
        let args = CommandLine.arguments
        let explicit = args.firstIndex(of: "--work").flatMap { $0 + 1 < args.count ? args[$0 + 1] : nil }
        let saved = explicit ?? UserDefaults.standard.string(forKey: "work.directory")
        if let saved { store = try? WorkingStore(root: URL(fileURLWithPath: saved)) }
    }
    private func chooseStore() throws -> WorkingStore {
        if let store { return store }
        let panel = NSOpenPanel()
        panel.title = "Lokalen Arbeitsordner der Finanzwerkstatt wählen"
        panel.message = "Wähle den bisherigen Arbeitsordner oder einen neuen Ordner für deine BagIt-Kassetten."
        panel.canChooseDirectories = true; panel.canChooseFiles = false; panel.canCreateDirectories = true
        guard panel.runModal() == .OK, let url = panel.url else { throw StoreError.invalid("Kein Arbeitsordner gewählt.") }
        let chosen = try WorkingStore(root: url)
        UserDefaults.standard.set(url.path, forKey: "work.directory")
        store = chosen
        return chosen
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.scheme == "finanzwerkstatt",
              let object = message.body as? [String: Any], let id = object["id"] as? Int,
              let method = object["method"] as? String, let value = object["value"] as? [String: Any] else { return }
        do {
            if method == "passkey", let challenge = value["challenge"] as? String {
                try authenticate(id, challenge: challenge)
                return
            }
            if method == "diagnostic" {
                let text = value["message"] as? String ?? "Ladefehler"
                let literal = String(data: try JSONSerialization.data(withJSONObject: text, options: .fragmentsAllowed), encoding: .utf8)!
                web?.evaluateJavaScript("{const p=document.createElement('pre');p.textContent=\(literal);document.body.prepend(p)}")
                return
            }
            if method == "sha256", let text = value["contents"] as? String, let bytes = Data(base64Encoded: text) {
                reply(id, SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()); return
            }
            if method == "print", let web {
                let info = NSPrintInfo.shared.copy() as! NSPrintInfo
                info.paperSize = NSSize(width: 595.28, height: 841.89)
                let operation = web.printOperation(with: info)
                operation.showsPrintPanel = true
                reply(id, ["done": operation.run()])
                return
            }
            if method == "openAttachment" {
                guard let text = value["contents"] as? String, let bytes = Data(base64Encoded: text),
                      let name = value["name"] as? String, let ext = value["ext"] as? String
                else { throw StoreError.invalid("Ungültiger Beleg.") }
                let file = try AttachmentCopy.create(bytes: bytes, name: name, ext: ext)
                Lifecycle.viewerCopies.append(file)
                guard NSWorkspace.shared.open(file) else {
                    throw StoreError.invalid("Keine Standard-App zum Öffnen gefunden. Bitte den Beleg herunterladen.")
                }
                reply(id, ["done": true])
                return
            }
            if method == "export" {
                guard let text = value["contents"] as? String, let bytes = Data(base64Encoded: text), let name = value["name"] as? String else { throw StoreError.invalid("Ungültiger Export.") }
                let panel = NSSavePanel(); panel.nameFieldStringValue = URL(fileURLWithPath: name).lastPathComponent
                guard panel.runModal() == .OK, let url = panel.url else { reply(id, ["done": false]); return }
                try bytes.write(to: url, options: .atomic)
                reply(id, ["done": true]); return
            }
            let selected = try chooseStore()
            queue.async { [weak self] in
                do {
                    let result: Any
                    switch method {
                    case "get": result = try selected.get(value["id"] as? String ?? "") as Any? ?? NSNull()
                    case "all": result = try selected.all()
                    case "put": result = try selected.put(value)
                    default: throw StoreError.invalid("Unbekannte lokale Aktion.")
                    }
                    DispatchQueue.main.async { self?.reply(id, result) }
                } catch { let description = error.localizedDescription; DispatchQueue.main.async { self?.reply(id, NSNull(), description) } }
            }
        } catch { reply(id, NSNull(), error.localizedDescription) }
    }
    private func reply(_ id: Int, _ value: Any, _ error: String? = nil) {
        let json = try! JSONSerialization.data(withJSONObject: [id, value, error as Any? ?? NSNull()], options: [.fragmentsAllowed, .sortedKeys])
        web?.evaluateJavaScript("globalThis.budgetNativeResponse(...\(String(data: json, encoding: .utf8)!))", completionHandler: nil)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { webView.window?.delegate = self }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if closing { return true }
        web?.evaluateJavaScript("globalThis.budgetCanClose?.() ?? true") { [weak self] value, _ in
            if value as? Bool == true { self?.closing = true; sender.performClose(nil) }
            else {
                let alert = NSAlert(); alert.messageText = "Noch nicht gesichert"
                alert.informativeText = "Warte auf die lokale Sicherung oder exportiere die Vorschau über das Menü oben rechts."
                alert.runModal()
            }
        }
        return false
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = navigationAction.request.url
        let permitted = url?.scheme == "finanzwerkstatt" && url?.host == "app"
        decisionHandler(permitted ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, start urlSchemeTask: any WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url, url.host == "app" else { urlSchemeTask.didFailWithError(StoreError.invalid("Ungültige App-Ressource.")); return }
        let root = Bundle.main.resourceURL!.appendingPathComponent("Web")
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            urlSchemeTask.didFailWithError(StoreError.invalid("App-Ressource fehlt.")); return
        }
        let mime = ["mjs": "text/javascript", "js": "text/javascript", "html": "text/html", "css": "text/css", "json": "application/json"][file.pathExtension] ?? "application/octet-stream"
        urlSchemeTask.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": mime, "Access-Control-Allow-Origin": "*"])!)
        urlSchemeTask.didReceive(data); urlSchemeTask.didFinish()
    }
    func webView(_ webView: WKWebView, stop urlSchemeTask: any WKURLSchemeTask) {}
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel(); panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseFiles = true; panel.canChooseDirectories = false
        completionHandler(panel.runModal() == .OK ? panel.urls : nil)
    }
}
