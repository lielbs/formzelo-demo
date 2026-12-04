import Capacitor
import UIKit

/// The app's bridge view controller (Main.storyboard). It registers Formangle's own plugins, which
/// live in the app target rather than in an npm package, and owns the app's orientation.
///
/// Formangle is a portrait app. The one exception is the restaurant floor map: in its full-screen
/// mode the phone may turn sideways (FormangleOrientationPlugin). Info.plist lists the landscape
/// orientations so iOS allows them at all; this controller narrows them back to portrait everywhere
/// else. (Ordinary page JavaScript cannot unlock orientation on iOS; this is the native way.)
class FormangleViewController: CAPBridgeViewController {
    /// Set by FormangleOrientationPlugin while the floor map is full screen.
    var allowsLandscape = false

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(FormanglePrintPlugin())
        bridge?.registerPluginInstance(FormangleOrientationPlugin())
    }

    override open var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        allowsLandscape ? [.portrait, .landscapeLeft, .landscapeRight] : .portrait
    }

    override open var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation {
        .portrait
    }
}

/// Lets the floor map's full-screen mode turn sideways when the person turns the phone, and returns
/// the app to portrait after.
///
/// setLandscape({ allow: true })   the map is full screen: the phone may turn sideways
/// setLandscape({ allow: false })  back to portrait only (iOS turns the screen back if it is sideways)
///
/// The app never forces the turn (requestGeometryUpdate): on iOS 26 a forced turn leaves the WKWebView
/// half drawn and can break its touch handling. Updating the supported orientations is the system's
/// own path, the same as an app that simply supports landscape.
@objc(FormangleOrientationPlugin)
public class FormangleOrientationPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FormangleOrientationPlugin"
    public let jsName = "FormangleOrientation"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setLandscape", returnType: CAPPluginReturnPromise)
    ]

    @objc func setLandscape(_ call: CAPPluginCall) {
        let allow = call.getBool("allow") ?? false
        DispatchQueue.main.async {
            guard let controller = self.bridge?.viewController as? FormangleViewController else {
                call.reject("The app's view controller is not available")
                return
            }
            controller.allowsLandscape = allow
            if #available(iOS 16.0, *) {
                controller.setNeedsUpdateOfSupportedInterfaceOrientations()
            } else {
                UIViewController.attemptRotationToDeviceOrientation()
            }
            call.resolve()
        }
    }
}
