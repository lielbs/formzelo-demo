import Capacitor
import UIKit

/// The app's bridge view controller (Main.storyboard). It exists to register Formangle's own
/// plugins, which live in the app target rather than in an npm package.
class FormangleViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(FormanglePrintPlugin())
    }
}
