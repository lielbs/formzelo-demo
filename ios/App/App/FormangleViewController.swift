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

/// Lets the floor map's full-screen mode turn sideways, and turns the app back to portrait after.
///
/// setLandscape({ allow: true, turn: true })   the map opens full screen: allow landscape and turn now
/// setLandscape({ allow: true, turn: false })  allow landscape, follow the phone (no forced turn)
/// setLandscape({ allow: false })              back to portrait only (turns back if sideways)
@objc(FormangleOrientationPlugin)
public class FormangleOrientationPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FormangleOrientationPlugin"
    public let jsName = "FormangleOrientation"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setLandscape", returnType: CAPPluginReturnPromise)
    ]

    @objc func setLandscape(_ call: CAPPluginCall) {
        let allow = call.getBool("allow") ?? false
        let turn = call.getBool("turn") ?? false
        DispatchQueue.main.async {
            guard let controller = self.bridge?.viewController as? FormangleViewController else {
                call.reject("The app's view controller is not available")
                return
            }
            controller.allowsLandscape = allow
            let target: UIInterfaceOrientationMask? = !allow ? .portrait : (turn ? .landscape : nil)
            if #available(iOS 16.0, *) {
                controller.setNeedsUpdateOfSupportedInterfaceOrientations()
                if let target = target, let scene = controller.view.window?.windowScene {
                    scene.requestGeometryUpdate(.iOS(interfaceOrientations: target)) { _ in
                        // Refused (for example while a sheet is presented): the phone's own turn still works.
                    }
                }
            } else if let target = target {
                // iOS 15: the documented way before geometry requests.
                let orientation: UIInterfaceOrientation = target == .portrait ? .portrait : .landscapeRight
                UIDevice.current.setValue(orientation.rawValue, forKey: "orientation")
                UIViewController.attemptRotationToDeviceOrientation()
            }
            call.resolve()
        }
    }
}
