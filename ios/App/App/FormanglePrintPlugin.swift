import Capacitor
import UIKit
import WebKit

/// Printing for the Formangle app. A WKWebView does not implement window.print() on iOS, so the
/// report's "save as PDF or print" and the QR print kit go through the system print sheet here
/// (which also offers saving as PDF and AirPrint).
///
/// printPage: what the app shows now, laid out with its print stylesheet.
/// printHtml: a document of its own (the QR kit), loaded off screen and printed once it has loaded.
@objc(FormanglePrintPlugin)
public class FormanglePrintPlugin: CAPPlugin, CAPBridgedPlugin, WKNavigationDelegate {
    public let identifier = "FormanglePrintPlugin"
    public let jsName = "FormanglePrint"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "printPage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "printHtml", returnType: CAPPluginReturnPromise)
    ]

    /// The off-screen page being loaded for printHtml, with the call waiting on it.
    private var pending: (view: WKWebView, call: CAPPluginCall, jobName: String)?

    @objc func printPage(_ call: CAPPluginCall) {
        let jobName = call.getString("jobName") ?? "Formangle"
        DispatchQueue.main.async {
            guard let webView = self.bridge?.webView else {
                call.reject("The page is not available")
                return
            }
            self.present(webView.viewPrintFormatter(), jobName: jobName, call: call, keepAlive: nil)
        }
    }

    @objc func printHtml(_ call: CAPPluginCall) {
        guard let html = call.getString("html"), !html.isEmpty else {
            call.reject("html is required")
            return
        }
        let jobName = call.getString("jobName") ?? "Formangle"
        DispatchQueue.main.async {
            if let previous = self.pending {
                previous.call.reject("Replaced by a newer print request")
            }
            // A4 at 96 dpi; the print formatter paginates the content for the chosen paper.
            let view = WKWebView(frame: CGRect(x: 0, y: 0, width: 794, height: 1123))
            view.navigationDelegate = self
            self.pending = (view, call, jobName)
            view.loadHTMLString(html, baseURL: nil)
        }
    }

    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let job = pending, job.view === webView else { return }
        pending = nil
        present(webView.viewPrintFormatter(), jobName: job.jobName, call: job.call, keepAlive: webView)
    }

    public func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        guard let job = pending, job.view === webView else { return }
        pending = nil
        job.call.reject(error.localizedDescription)
    }

    private func present(_ formatter: UIPrintFormatter, jobName: String, call: CAPPluginCall, keepAlive: WKWebView?) {
        let info = UIPrintInfo(dictionary: nil)
        info.outputType = .general
        info.jobName = jobName
        let controller = UIPrintInteractionController.shared
        controller.printInfo = info
        controller.printFormatter = formatter
        controller.present(animated: true) { _, completed, error in
            // The off-screen page must live until the print sheet is done with it.
            withExtendedLifetime(keepAlive) {
                if let error = error {
                    call.reject(error.localizedDescription)
                } else {
                    call.resolve(["completed": completed])
                }
            }
        }
    }
}
