import UIKit
import WebKit
import Network

/// Revival Studio Camera for iPhone: this phone as a camera for Revival Studio on the same Wi-Fi.
/// A connect screen (finds the computer on the Wi-Fi, or type the address and code), then the camera page that the computer serves,
/// shown full screen with the camera and microphone allowed. The page shows the red "on air" frame, studio messages, zoom,
/// torch and quality; this app keeps the screen awake, finds the computer and dims the screen while on air.
final class ViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private var web: WKWebView!
    private var onCam = false
    private var camHost = ""
    private let ud = UserDefaults.standard
    private var scanning = false
    private var dimmed = false
    private var savedBrightness: CGFloat = 0.5
    private var infoTimer: Timer?

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .all }

    override func viewDidLoad() {
        super.viewDidLoad()
        let navy = UIColor(red: 0.04, green: 0.08, blue: 0.16, alpha: 1)
        view.backgroundColor = navy
        UIApplication.shared.isIdleTimerDisabled = true
        UIDevice.current.isBatteryMonitoringEnabled = true
        let cfg = WKWebViewConfiguration()
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.userContentController.add(self, name: "native")
        web = WKWebView(frame: view.bounds, configuration: cfg)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = navy
        web.scrollView.backgroundColor = navy
        web.scrollView.bounces = false
        view.addSubview(web)
        injectShim()
        showConnect(nil)
        infoTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in self?.pushInfo() }
    }

    // MARK: the bridge the pages use (same names as the Android app)

    private func injectShim() {
        let saved = ud.string(forKey: "saved") ?? "{}"
        let lit = (try? JSONEncoder().encode(saved)).flatMap { String(data: $0, encoding: .utf8) } ?? "\"{}\""
        let js = """
        window.__nativeInfo={battery:-1,temp:0};
        window.TRMWO_CAM_NATIVE={
          saved:function(){return \(lit);},
          connect:function(u,n,s){window.webkit.messageHandlers.native.postMessage({a:"connect",url:u,name:n,save:s});},
          scan:function(){window.webkit.messageHandlers.native.postMessage({a:"scan"});},
          home:function(){window.webkit.messageHandlers.native.postMessage({a:"home"});},
          dim:function(on){window.webkit.messageHandlers.native.postMessage({a:"dim",on:!!on});},
          info:function(){return JSON.stringify(window.__nativeInfo);}
        };
        """
        let uc = web.configuration.userContentController
        uc.removeAllUserScripts()
        uc.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let d = m.body as? [String: Any], let a = d["a"] as? String else { return }
        switch a {
        case "connect":
            ud.set((d["save"] as? String) ?? "{}", forKey: "saved")
            injectShim()
            open(url: (d["url"] as? String) ?? "", name: (d["name"] as? String) ?? "")
        case "scan": scan()
        case "home": onCam = false; dim(false); showConnect(nil)
        case "dim": dim((d["on"] as? Bool) ?? false)
        default: break
        }
    }

    private func js(_ code: String) {
        DispatchQueue.main.async { self.web.evaluateJavaScript(code, completionHandler: nil) }
    }

    private func pushInfo() {
        let l = UIDevice.current.batteryLevel
        let b = l < 0 ? -1 : Int(l * 100)
        js("window.__nativeInfo={battery:\(b),temp:0}")
    }

    private func showConnect(_ err: String?) {
        guard let dir = Bundle.main.resourceURL else { return }
        var c = URLComponents(url: dir.appendingPathComponent("connect.html"), resolvingAgainstBaseURL: false)
        if let e = err { c?.queryItems = [URLQueryItem(name: "err", value: e)] }
        if let u = c?.url { web.loadFileURL(u, allowingReadAccessTo: dir) }
    }

    /// only addresses on a home or office network (never the internet)
    private func isLan(_ h: String) -> Bool {
        if h.hasSuffix(".local") { return true }
        let p = h.split(separator: ".").compactMap { Int($0) }
        if p.count != 4 { return false }
        return p[0] == 10 || (p[0] == 192 && p[1] == 168) || (p[0] == 172 && p[1] >= 16 && p[1] <= 31) || (p[0] == 169 && p[1] == 254) || p[0] == 127
    }

    private func open(url: String, name: String) {
        guard var c = URLComponents(string: url), c.scheme == "https", let host = c.host, isLan(host) else {
            js("window.__err&&window.__err('That address is not on this Wi-Fi network.')")
            return
        }
        let frag = c.fragment
        c.fragment = nil
        c.path = "/camera.html"
        c.queryItems = [URLQueryItem(name: "auto", value: "1"), URLQueryItem(name: "name", value: name)]
        c.fragment = frag
        camHost = host
        onCam = true
        if let u = c.url { web.load(URLRequest(url: u)) }
    }

    private func dim(_ on: Bool) {
        DispatchQueue.main.async {
            if on && !self.dimmed { self.savedBrightness = UIScreen.main.brightness; self.dimmed = true; UIScreen.main.brightness = 0.04 }
            else if !on && self.dimmed { self.dimmed = false; UIScreen.main.brightness = self.savedBrightness }
        }
    }

    // MARK: web view delegates

    // the computer's own certificate is self-made: accept it, but only for an address on this local network
    func webView(_ webView: WKWebView, didReceive challenge: URLAuthenticationChallenge,
                 completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        let ps = challenge.protectionSpace
        if ps.authenticationMethod == NSURLAuthenticationMethodServerTrust, onCam, ps.host == camHost, isLan(ps.host), let t = ps.serverTrust {
            completionHandler(.useCredential, URLCredential(trust: t))
        } else {
            completionHandler(.cancelAuthenticationChallenge, nil)
        }
    }

    @available(iOS 15.0, *)
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo,
                 type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(onCam && origin.host == camHost ? .grant : .deny)
    }

    private func failed() {
        if onCam {
            onCam = false
            showConnect("Couldn't reach the computer. Check that Revival Studio is open there, Phone cameras is switched on, and the phone is on the same Wi-Fi.")
        }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed() }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed() }

    // MARK: finding the computer on the Wi-Fi

    private func localIPv4() -> String? {
        var addr: String?
        var ifaddr: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&ifaddr) == 0, let first = ifaddr else { return nil }
        defer { freeifaddrs(ifaddr) }
        var p: UnsafeMutablePointer<ifaddrs>? = first
        while let cur = p {
            let i = cur.pointee
            if let sa = i.ifa_addr, sa.pointee.sa_family == UInt8(AF_INET), String(cString: i.ifa_name) == "en0" {
                var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
                getnameinfo(sa, socklen_t(sa.pointee.sa_len), &host, socklen_t(host.count), nil, 0, NI_NUMERICHOST)
                addr = String(cString: host)
            }
            p = i.ifa_next
        }
        return addr
    }

    private final class TrustAll: NSObject, URLSessionDelegate {
        func urlSession(_ s: URLSession, didReceive c: URLAuthenticationChallenge,
                        completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
            if let t = c.protectionSpace.serverTrust { completionHandler(.useCredential, URLCredential(trust: t)) }
            else { completionHandler(.performDefaultHandling, nil) }
        }
    }

    /// the address answers like the Revival Studio camera page (nothing is sent)
    private func verify(_ ip: String, _ port: Int) -> Bool {
        guard let u = URL(string: "https://\(ip):\(port)/camera.html") else { return false }
        var ok = false
        let sem = DispatchSemaphore(value: 0)
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 2
        let s = URLSession(configuration: cfg, delegate: TrustAll(), delegateQueue: nil)
        s.dataTask(with: u) { data, resp, _ in
            if let r = resp as? HTTPURLResponse, r.statusCode == 200, let d = data, let t = String(data: d.prefix(6000), encoding: .utf8) { ok = t.contains("trmwo-cam") }
            sem.signal()
        }.resume()
        _ = sem.wait(timeout: .now() + 4)
        s.invalidateAndCancel()
        return ok
    }

    private func scan() {
        if scanning { return }
        scanning = true
        guard let mine = localIPv4() else {
            scanning = false
            js("window.__scanDone&&window.__scanDone('The phone is not on a Wi-Fi network. Allow Local Network for this app in Settings.')")
            return
        }
        let parts = mine.split(separator: ".")
        let base = parts.dropLast().joined(separator: ".") + "."
        DispatchQueue.global().async { [weak self] in
            guard let self = self else { return }
            var found = 0
            let lock = NSLock()
            for port in 8443...8452 {
                if found > 0 { break }
                let group = DispatchGroup()
                for i in 1..<255 {
                    let ip = base + String(i)
                    if ip == mine { continue }
                    group.enter()
                    let conn = NWConnection(host: NWEndpoint.Host(ip), port: NWEndpoint.Port(rawValue: UInt16(port))!, using: .tcp)
                    var done = false
                    let finish: (Bool) -> Void = { ok in
                        lock.lock()
                        if done { lock.unlock(); return }
                        done = true
                        lock.unlock()
                        conn.cancel()
                        if ok && self.verify(ip, port) {
                            lock.lock(); found += 1; lock.unlock()
                            self.js("window.__found&&window.__found('\(ip)',\(port))")
                        }
                        group.leave()
                    }
                    conn.stateUpdateHandler = { st in
                        switch st {
                        case .ready: finish(true)
                        case .failed, .waiting: finish(false)
                        default: break
                        }
                    }
                    conn.start(queue: DispatchQueue.global())
                    DispatchQueue.global().asyncAfter(deadline: .now() + 0.7) { finish(false) }
                }
                _ = group.wait(timeout: .now() + 20)
            }
            self.scanning = false
            self.js("window.__scanDone&&window.__scanDone(" + (found == 0 ? "'Revival Studio was not found. Open it on the computer, switch on Phone cameras, and keep both on the same Wi-Fi (and allow Local Network for this app). Or type the address below.'" : "''") + ")")
        }
    }
}
