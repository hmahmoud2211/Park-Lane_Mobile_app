import XCTest

/// Signs the installed Parklane app in on the booted simulator, so screenshots can then be taken with
/// `xcrun simctl launch ... -visualPath visual/<Route>` + `xcrun simctl io ... screenshot`.
/// Credentials come from the environment (TEST_RUNNER_SHOT_EMAIL / TEST_RUNNER_SHOT_PASSWORD), never from this file.
final class SignInTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
        executionTimeAllowance = 180
        Self.skipIdleWait()
    }

    /// The app animates its background forever, so XCUITest's "wait for the app to idle" never ends (60 s per
    /// action). Replace those waits with no-ops.
    private static var patched = false
    private static func skipIdleWait() {
        guard !patched, let cls = NSClassFromString("XCUIApplicationProcess") else { return }
        patched = true
        let one: @convention(block) (AnyObject, Bool) -> Void = { _, _ in }
        let two: @convention(block) (AnyObject, Bool, Bool) -> Void = { _, _, _ in }
        if let m = class_getInstanceMethod(cls, NSSelectorFromString("waitForQuiescenceIncludingAnimationsIdle:")) {
            method_setImplementation(m, imp_implementationWithBlock(one))
        }
        if let m = class_getInstanceMethod(cls, NSSelectorFromString("waitForQuiescenceIncludingAnimationsIdle:isPreEvent:")) {
            method_setImplementation(m, imp_implementationWithBlock(two))
        }
    }

    /// Types into a field until it holds exactly `text` (the first keys can be lost while the keyboard appears).
    private func fill(_ field: XCUIElement, _ text: String, secure: Bool, in app: XCUIApplication) {
        for _ in 0..<4 {
            field.tap()
            sleep(2)
            if let current = field.value as? String, !current.isEmpty, current != field.placeholderValue {
                // Clear what is there.
                field.tap(withNumberOfTaps: 1, numberOfTouches: 1)
                let deletes = String(repeating: XCUIKeyboardKey.delete.rawValue, count: current.count + 4)
                field.typeText(deletes)
            }
            field.typeText(text)
            sleep(1)
            if secure {
                if let value = field.value as? String, value.count == text.count { return }
            } else if (field.value as? String) == text {
                return
            }
        }
        XCTFail("could not type into field")
    }

    func testSignIn() throws {
        let env = ProcessInfo.processInfo.environment
        let email = try XCTUnwrap(env["SHOT_EMAIL"], "SHOT_EMAIL not set")
        let password = try XCTUnwrap(env["SHOT_PASSWORD"], "SHOT_PASSWORD not set")

        let app = XCUIApplication(bundleIdentifier: "com.emsiot.parklane")
        app.launchArguments = ["-visualPath", "visual/Login"]
        app.launch()

        let field = app.textFields.firstMatch
        if !field.waitForExistence(timeout: 25) {
            // Already signed in: the app skips the sign-in screen and shows the signed-in tabs.
            let tabs = app.descendants(matching: .any).matching(NSPredicate(format: "label ==[c] 'Settings' OR label ==[c] 'Home'")).firstMatch
            XCTAssertTrue(tabs.waitForExistence(timeout: 10), "neither the sign-in screen nor the signed-in app appeared")
            return
        }
        sleep(2)
        fill(field, email, secure: false, in: app)

        let secret = app.secureTextFields.firstMatch
        XCTAssertTrue(secret.waitForExistence(timeout: 5))
        fill(secret, password, secure: true, in: app)

        let button = app.buttons.matching(NSPredicate(format: "label BEGINSWITH[c] 'Sign in'")).firstMatch
        if button.waitForExistence(timeout: 5) {
            button.tap()
        } else {
            secret.typeText("\n")
        }
        // Signed in once the sign-in field is gone.
        var waited = 0
        while field.exists && waited < 30 {
            sleep(1)
            waited += 1
        }
        XCTAssertFalse(field.exists, "still on the sign-in screen")
        sleep(3)
    }

    /// Prints the accessibility tree of whatever screen the app shows (used to find tap targets).
    func testDumpTree() throws {
        let app = XCUIApplication(bundleIdentifier: "com.emsiot.parklane")
        app.activate()
        sleep(2)
        print("TREE-BEGIN\n\(app.debugDescription)\nTREE-END")
    }
}
