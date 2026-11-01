import SwiftUI
import WebKit
import AVFoundation

struct ContentView: View {
    var body: some View {
        HybridWebView()
            .edgesIgnoringSafeArea(.all)
    }
}

class LocalSchemeHandler: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(NSError(domain: "LocalScheme", code: -1, userInfo: nil))
            return
        }
        
        var path = url.path
        if path.isEmpty || path == "/" {
            path = "/index.html"
        }
        if path.hasPrefix("/") {
            path.removeFirst()
        }
        
        guard let bundlePath = Bundle.main.path(forResource: "www", ofType: nil) else {
            urlSchemeTask.didFailWithError(NSError(domain: "LocalScheme", code: -1, userInfo: nil))
            return
        }
        
        let fileUrl = URL(fileURLWithPath: bundlePath).appendingPathComponent(path)
        
        do {
            let data = try Data(contentsOf: fileUrl)
            let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": getMimeType(for: path), "Access-Control-Allow-Origin": "*"])!
            urlSchemeTask.didReceive(response)
            urlSchemeTask.didReceive(data)
            urlSchemeTask.didFinish()
        } catch {
            let indexUrl = URL(fileURLWithPath: bundlePath).appendingPathComponent("index.html")
            if let indexData = try? Data(contentsOf: indexUrl) {
                let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": "text/html", "Access-Control-Allow-Origin": "*"])!
                urlSchemeTask.didReceive(response)
                urlSchemeTask.didReceive(indexData)
                urlSchemeTask.didFinish()
            } else {
                urlSchemeTask.didFailWithError(error)
            }
        }
    }
    
    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}
    
    private func getMimeType(for path: String) -> String {
        if path.hasSuffix(".html") { return "text/html" }
        if path.hasSuffix(".css") { return "text/css" }
        if path.hasSuffix(".js") { return "application/javascript" }
        if path.hasSuffix(".svg") { return "image/svg+xml" }
        if path.hasSuffix(".png") { return "image/png" }
        if path.hasSuffix(".ico") { return "image/x-icon" }
        if path.hasSuffix(".json") { return "application/json" }
        return "application/octet-stream"
    }
}

struct HybridWebView: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let webConfiguration = WKWebViewConfiguration()
        webConfiguration.allowsInlineMediaPlayback = true
        webConfiguration.mediaTypesRequiringUserActionForPlayback = []
        webConfiguration.setURLSchemeHandler(LocalSchemeHandler(), forURLScheme: "readapp")
        
        let userContentController = WKUserContentController()
        userContentController.add(context.coordinator, name: "ttsControl")
        userContentController.add(context.coordinator, name: "dataControl")
        userContentController.add(context.coordinator, name: "syncControl")
        NetworkMonitor.shared.startMonitoring()
        let initialOnline = NetworkMonitor.shared.isOnline
        let initScript = WKUserScript(
            source: "window.__nativeInitialOnline = \(initialOnline);",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        userContentController.addUserScript(initScript)
        webConfiguration.userContentController = userContentController
        
        let webView = WKWebView(frame: .zero, configuration: webConfiguration)
        webView.scrollView.bounces = false
        webView.isOpaque = false
        webView.backgroundColor = UIColor.clear
        webView.uiDelegate = context.coordinator
        webView.navigationDelegate = context.coordinator
        context.coordinator.webView = webView
        NetworkMonitor.shared.webView = webView
        
        if let url = URL(string: "readapp://localhost/index.html") {
            webView.load(URLRequest(url: url))
        }
        return webView
    }
    
    func updateUIView(_ uiView: WKWebView, context: Context) {}
    
    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }
    
    class Coordinator: NSObject, WKScriptMessageHandler, WKUIDelegate, WKNavigationDelegate {
        var parent: HybridWebView
        weak var webView: WKWebView?
        
        init(_ parent: HybridWebView) {
            self.parent = parent
            super.init()
            NotificationCenter.default.addObserver(
                self,
                selector: #selector(onTTSProgress(_:)),
                name: NSNotification.Name("TTSProgressChanged"),
                object: nil
            )
            NotificationCenter.default.addObserver(
                self,
                selector: #selector(onTTSState(_:)),
                name: NSNotification.Name("TTSStateChanged"),
                object: nil
            )
            NotificationCenter.default.addObserver(
                self,
                selector: #selector(onTTSListeningDuration(_:)),
                name: NSNotification.Name("TTSListeningDurationSync"),
                object: nil
            )
            NotificationCenter.default.addObserver(
                self,
                selector: #selector(onAppWillEnterForeground),
                name: UIApplication.willEnterForegroundNotification,
                object: nil
            )
        }
        
        deinit {
            NotificationCenter.default.removeObserver(self)
        }
        
        @objc private func onTTSProgress(_ notification: Notification) {
            guard let index = notification.userInfo?["index"] as? Int else { return }
            let sliceArg = notification.userInfo?["sliceIndex"] as? Int != nil ? "\(notification.userInfo!["sliceIndex"]!)" : "undefined"
            // F-B2: 透传 textPrefix 供 Web 端做进度校准
            let prefixArg: String
            if let raw = notification.userInfo?["textPrefix"] as? String {
                let escaped = raw.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "'", with: "\\'")
                prefixArg = "'\(escaped)'"
            } else {
                prefixArg = "undefined"
            }
            LogManager.shared.log("🌉 透传 TTS 进度到 Web: index=\(index), slice=\(sliceArg), prefix=\(prefixArg)", category: "Hybrid")
            DispatchQueue.main.async { [weak self] in
                guard let webView = self?.webView else {
                    LogManager.shared.log("⚠️ 透传 TTS 进度失败: webView 为 nil (index=\(index), slice=\(sliceArg))", category: "Hybrid")
                    return
                }
                webView.evaluateJavaScript("window.__nativeBridgeTTSProgress && window.__nativeBridgeTTSProgress(\(index), \(sliceArg), \(prefixArg))")
            }
        }
        
        @objc private func onTTSState(_ notification: Notification) {
            guard let state = notification.userInfo?["state"] as? String else { return }
            DispatchQueue.main.async { [weak self] in
                self?.webView?.evaluateJavaScript("window.__nativeBridgeTTSStateChange && window.__nativeBridgeTTSStateChange('\(state)')")
            }
        }

        @objc private func onTTSListeningDuration(_ notification: Notification) {
            DispatchQueue.main.async { [weak self] in
                self?.drainPendingListeningDurations()
            }
        }

        func drainPendingListeningDurations() {
            guard let webView = self.webView else { return }
            let pending = TTSManager.shared.getPendingDurations()
            guard !pending.isEmpty else { return }

            for (bookUrl, duration) in pending {
                guard duration >= 0.5 else {
                    TTSManager.shared.acknowledgePendingDuration(bookUrl: bookUrl, duration: duration)
                    continue
                }
                let escapedBookUrl = bookUrl.replacingOccurrences(of: "'", with: "\\'")
                webView.evaluateJavaScript("window.__nativeBridgeTTSDurationSync && window.__nativeBridgeTTSDurationSync({ bookUrl: '\(escapedBookUrl)', durationSeconds: \(duration) })") { [bookUrl, duration] _, error in
                    if error == nil {
                        TTSManager.shared.acknowledgePendingDuration(bookUrl: bookUrl, duration: duration)
                        LogManager.shared.log("✅ 成功回补后台听书时长: \(bookUrl), \(duration)秒", category: "TTS")
                    } else {
                        LogManager.shared.log("⚠️ 回补后台听书时长推迟重试: \(error?.localizedDescription ?? "")", category: "TTS")
                    }
                }
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            drainPendingListeningDurations()
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            LogManager.shared.log("⚠️ WebContent 进程被系统终止(OOM/挂起)，触发自动重载恢复", category: "系统")
            DispatchQueue.main.async {
                webView.reload()
            }
        }

        @objc private func onAppWillEnterForeground() {
            TTSManager.shared.flushListeningDuration(force: true)
            DispatchQueue.main.async { [weak self] in
                self?.drainPendingListeningDurations()
            }
            guard TTSManager.shared.isPlaying else { return }
            TTSManager.shared.ensurePlaybackTimerRunning()
            let chapterIndex = TTSManager.shared.currentChapterIndex
            DispatchQueue.main.async { [weak self] in
                self?.webView?.evaluateJavaScript("window.__nativeBridgeTTSChapterChange && window.__nativeBridgeTTSChapterChange(\(chapterIndex))")
            }
        }
        
        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard let dict = message.body as? [String: Any],
                  let action = dict["action"] as? String else { return }
            let payload = dict["payload"] as? [String: Any]
            let callbackId = dict["callbackId"] as? String
            switch message.name {
            case "ttsControl":
                handleTTSControl(action: action, payload: payload)
            case "dataControl":
                handleDataControl(action: action, payload: payload, callbackId: callbackId, webView: message.webView)
            case "syncControl":
                handleSyncControl(action: action, payload: payload)
            default:
                break
            }
        }
        
        private func handleTTSControl(action: String, payload: [String: Any]?) {
            DispatchQueue.main.async {
                
                var safePayload = payload ?? [:]
                safePayload.removeValue(forKey: "chapters") // Remove chapters from logs to save space
                safePayload.removeValue(forKey: "sentences") // Remove sentences from logs to save space
                safePayload.removeValue(forKey: "text") // Remove full text // Remove sentences from logs to save space
                safePayload.removeValue(forKey: "preloadedChapters") // Remove preloaded chapters to save space
                if let cover = safePayload["coverUrl"] as? String, cover.count > 60 {
                    safePayload["coverUrl"] = "\(cover.prefix(40))... [长度: \(cover.count)]"
                }
                LogManager.shared.log("接收到 TTS 控制指令: action=\(action), payload=\(String(describing: safePayload))", category: "Hybrid")
                switch action {
                case "play":
                    let text = payload?["text"] as? String
                    let currentIndex = (payload?["currentIndex"] as? Int) ?? (payload?["currentIndex"] as? Double).map { Int($0) }
                    let startIndex = (payload?["startIndex"] as? Int) ?? (payload?["startIndex"] as? Double).map { Int($0) }
                    let startSliceIndex = (payload?["startSliceIndex"] as? Int) ?? (payload?["startSliceIndex"] as? Double).map { Int($0) }
                    let bookUrl = payload?["bookUrl"] as? String
                    let bookTitle = payload?["bookTitle"] as? String ?? "未知书名"
                    
                    guard let validText = text,
                          let validIndex = currentIndex,
                          let validBookUrl = bookUrl else {
                        LogManager.shared.log("❌ 朗读功能启动失败：缺少必要参数。text=\(text != nil), index=\(currentIndex != nil), bookUrl=\(bookUrl != nil)", category: "TTS错误")
                        return
                    }
                    
                    var parsedChapters = [BookChapter]()
                    if let chaptersData = payload?["chapters"] as? [[String: Any]] {
                        for c in chaptersData {
                            if let name = (c["name"] as? String) ?? (c["title"] as? String),
                               let url = c["url"] as? String,
                               let idx = (c["index"] as? Int) ?? (c["index"] as? Double).map({ Int($0) }) {
                                parsedChapters.append(BookChapter(title: name, url: url, index: idx, isVolume: nil, isPay: nil))
                            }
                        }
                    }
                    
                    if let preloaded = payload?["preloadedChapters"] as? [[String: Any]] {
                        self.injectChaptersPayload(preloaded, bookUrl: validBookUrl, bookSourceUrl: payload?["bookSourceUrl"] as? String)
                    }
                    
                    if let engineDict = payload?["httpTtsEngine"] as? [String: Any],
                       let eId = (engineDict["id"] as? String) ?? (engineDict["id"] as? NSNumber)?.stringValue,
                       let eUrl = engineDict["url"] as? String {
                        let eName = engineDict["name"] as? String
                        APIService.shared.registerTTS(id: eId, name: eName, url: eUrl)
                        UserPreferences.shared.selectedTTSId = eId
                    } else if let sId = payload?["speakerId"] as? String {
                        UserPreferences.shared.selectedTTSId = sId
                    } else if let sId = payload?["speakerId"] as? NSNumber {
                        UserPreferences.shared.selectedTTSId = sId.stringValue
                    }
                    if let rate = payload?["speechRate"] as? Double {
                        UserPreferences.shared.setSpeechRate(rate, for: UserPreferences.shared.selectedTTSId)
                    }

                    TTSManager.shared.startReading(
                        sentencesData: payload?["sentences"] as? [[String: Any]],
                        text: validText,

                        chapters: parsedChapters,
                        currentIndex: validIndex,
                        startIndex: startIndex,
                        startSliceIndex: startSliceIndex,
                        bookUrl: validBookUrl,
                        bookSourceUrl: payload?["bookSourceUrl"] as? String,
                        bookTitle: bookTitle,
                        coverUrl: payload?["coverUrl"] as? String,
                        onChapterChange: { [weak self] newChapterIndex in
                            DispatchQueue.main.async {
                                self?.webView?.evaluateJavaScript("window.__nativeBridgeTTSChapterChange && window.__nativeBridgeTTSChapterChange(\(newChapterIndex))")
                            }
                        }
                    )
                    LogManager.shared.log("✅ JS Bridge Play TTS Started", category: "Hybrid")
                case "supplyChapters":
                    if let validBookUrl = payload?["bookUrl"] as? String,
                       let chaptersList = payload?["chapters"] as? [[String: Any]] {
                        let bookSourceUrl = payload?["bookSourceUrl"] as? String
                        self.injectChaptersPayload(chaptersList, bookUrl: validBookUrl, bookSourceUrl: bookSourceUrl)
                    }
                case "pause":
                    TTSManager.shared.pause()
                case "resume":
                    TTSManager.shared.resume()
                case "stop":
                    TTSManager.shared.stop()
                case "next":
                    TTSManager.shared.nextSentence()
                case "prev":
                    TTSManager.shared.previousSentence()
                case "getState":
                    let chIdx = TTSManager.shared.currentChapterIndex
                    let isP = TTSManager.shared.isPlaying
                    let isPaused = TTSManager.shared.isPaused
                    DispatchQueue.main.async { [weak self] in
                        self?.webView?.evaluateJavaScript("window.__nativeBridgeTTSSyncState && window.__nativeBridgeTTSSyncState({ chapterIndex: \(chIdx), isPlaying: \(isP), isPaused: \(isPaused) })")
                    }
                case "updateSlices":
                    if let sentencesData = payload?["sentences"] as? [[String: Any]],
                       let chapterIndex = (payload?["currentIndex"] as? Int) ?? (payload?["currentIndex"] as? Double).map({ Int($0) }) {
                        TTSManager.shared.updateSentencesSlices(currentIndex: chapterIndex, sentencesData: sentencesData)
                    }
                case "setConfig":
                    if let config = payload {
                        let speakerId: String?
                        if let s = config["speakerId"] as? String {
                            speakerId = s
                        } else if let n = config["speakerId"] as? Int {
                            speakerId = String(n)
                        } else if let d = config["speakerId"] as? Double {
                            speakerId = String(Int(d))
                        } else {
                            speakerId = nil
                        }
                        
                        if let speakerId = speakerId {
                            UserPreferences.shared.selectedTTSId = speakerId
                            if let preload = config["preloadCount"] as? Int {
                                UserPreferences.shared.setPreloadCount(preload, for: speakerId)
                            }
                            if let gap = config["gapReduction"] as? Double {
                                UserPreferences.shared.setGapReduction(gap, for: speakerId)
                            }
                            if let rate = config["speechRate"] as? Double {
                                UserPreferences.shared.setSpeechRate(rate, for: speakerId)
                            }
                        }
                        
                        if let url = config["serverURL"] as? String, !url.isEmpty {
                            UserPreferences.shared.serverURL = url
                        }
                        if let token = config["accessToken"] as? String, !token.isEmpty {
                            UserPreferences.shared.accessToken = token
                        }
                    }
                default:
                    break
                }
            }
        }
        
        private func handleDataControl(action: String, payload: [String: Any]?, callbackId: String?, webView: WKWebView?) {
            if action == "getNetworkStatus" {
                let isOnline = NetworkMonitor.shared.isOnline
                if let callbackId = callbackId {
                    let js = "window.__nativeBridgeCallback('\(callbackId)', { isOnline: \(isOnline) }, null);"
                    DispatchQueue.main.async {
                        webView?.evaluateJavaScript(js)
                    }
                }
                return
            }
            if let callbackId = callbackId {
                let js = "window.__nativeBridgeCallback('\(callbackId)', null, null);"
                DispatchQueue.main.async {
                    webView?.evaluateJavaScript(js)
                }
            }
        }
        
        private func handleSyncControl(action: String, payload: [String: Any]?) {
            if action == "log" {
                let category = (payload?["category"] as? String) ?? "前端"
                let msg = (payload?["message"] as? String) ?? ""
                LogManager.shared.log(msg, category: category)
                return
            }
            LogManager.shared.log("接收到 Sync 控制指令: action=\(action), payload=\(String(describing: payload))", category: "Hybrid")
            if action == "saveProgress" {
                guard NetworkMonitor.shared.isOnline else {
                    LogManager.shared.log("当前处于离线/飞行模式，静默跳过原生 saveProgress", category: "网络")
                    return
                }
                guard let p = payload, let url = p["bookUrl"] as? String else {
                    LogManager.shared.log("❌ 进度同步失败：缺少 bookUrl", category: "网络")
                    return
                }
                guard let index = (p["chapterIndex"] as? Int) ?? (p["chapterIndex"] as? Double).map({ Int($0) }) ?? (p["index"] as? Int) ?? (p["index"] as? Double).map({ Int($0) }) else {
                    LogManager.shared.log("❌ 进度同步失败：缺少或无效的 chapterIndex/index", category: "网络")
                    return
                }
                if let url = p["serverURL"] as? String, !url.isEmpty {
                    UserPreferences.shared.serverURL = url
                }
                if let token = p["accessToken"] as? String, !token.isEmpty {
                    UserPreferences.shared.accessToken = token
                }
                let pos = p["chapterPos"] as? Double ?? p["position"] as? Double ?? 0
                Task {
                    do {
                        try await APIService.shared.saveBookProgress(bookUrl: url, index: index, pos: pos, title: nil)
                        LogManager.shared.log("✅ 进度同步成功", category: "网络")
                    } catch {
                        LogManager.shared.log("❌ 进度同步失败: \(error.localizedDescription)", category: "网络")
                    }
                }
            } else if action == "exportLogs" {
                DispatchQueue.main.async {
                    if let url = LogManager.shared.exportLogs() {
                        let activityVC = UIActivityViewController(activityItems: [url], applicationActivities: nil)
                        if let windowScene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
                           let rootViewController = windowScene.windows.first?.rootViewController {
                            var topController = rootViewController
                            while let presented = topController.presentedViewController { topController = presented }
                            if let popover = activityVC.popoverPresentationController {
                                popover.sourceView = topController.view
                                popover.sourceRect = CGRect(x: topController.view.bounds.midX, y: topController.view.bounds.midY, width: 0, height: 0)
                                popover.permittedArrowDirections = []
                            }
                            topController.present(activityVC, animated: true, completion: nil)
                        }
                    }
                }
            }
        }
        
        private func injectChaptersPayload(_ chaptersList: [[String: Any]], bookUrl: String, bookSourceUrl: String?) {
            Task {
                for item in chaptersList {
                    guard let content = item["content"] as? String, !content.isEmpty else { continue }
                    let idx = (item["index"] as? Int) ?? (item["index"] as? Double).map { Int($0) } ?? -1
                    let chUrl = item["url"] as? String
                    guard idx >= 0 else { continue }
                    await APIService.shared.injectChapterContent(
                        bookUrl: bookUrl,
                        bookSourceUrl: bookSourceUrl,
                        index: idx,
                        chapterUrl: chUrl,
                        content: content
                    )
                }
            }
        }

        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            let alert = UIAlertController(title: "提示", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "取消", style: .cancel, handler: { _ in completionHandler(false) }))
            alert.addAction(UIAlertAction(title: "确定", style: .default, handler: { _ in completionHandler(true) }))
            if let windowScene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
               let rootViewController = windowScene.windows.first?.rootViewController {
                var topController = rootViewController
                while let presented = topController.presentedViewController { topController = presented }
                topController.present(alert, animated: true, completion: nil)
            } else {
                completionHandler(false)
            }
        }
        
        func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
            let alert = UIAlertController(title: "提示", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "确定", style: .default, handler: { _ in completionHandler() }))
            if let windowScene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
               let rootViewController = windowScene.windows.first?.rootViewController {
                var topController = rootViewController
                while let presented = topController.presentedViewController { topController = presented }
                topController.present(alert, animated: true, completion: nil)
            } else {
                completionHandler()
            }
        }

        func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
            let alert = UIAlertController(title: "提示", message: prompt, preferredStyle: .alert)
            alert.addTextField { textField in
                textField.text = defaultText
            }
            alert.addAction(UIAlertAction(title: "取消", style: .cancel, handler: { _ in completionHandler(nil) }))
            alert.addAction(UIAlertAction(title: "确定", style: .default, handler: { _ in
                completionHandler(alert.textFields?.first?.text)
            }))
            if let windowScene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
               let rootViewController = windowScene.windows.first?.rootViewController {
                var topController = rootViewController
                while let presented = topController.presentedViewController { topController = presented }
                topController.present(alert, animated: true, completion: nil)
            } else {
                completionHandler(nil)
            }
        }
    }
}
