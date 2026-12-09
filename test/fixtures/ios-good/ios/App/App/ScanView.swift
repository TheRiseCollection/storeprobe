import AVFoundation
import CoreLocation

final class ScanView {
    // A comment that names CNContactStore must not count as a use.
    let location = CLLocationManager()

    func start() {
        let device = AVCaptureDevice.default(for: .video)
        UserDefaults.standard.set(true, forKey: "scanned")
        _ = device
    }
}
func askToTrack() { ATTrackingManager.requestTrackingAuthorization { _ in } }
