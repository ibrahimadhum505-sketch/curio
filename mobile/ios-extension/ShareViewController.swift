import UIKit
import UniformTypeIdentifiers

/**
 * Headless iOS Share Extension ("Save to Note").
 * Extracts highlighted plain text (public.plain-text) and optional URL (public.url)
 * from extensionContext?.inputItems, sends an async HTTPS POST to Supabase /rest/v1/notes,
 * and completes immediately to minimize interruption.
 */
final class ShareViewController: UIViewController {

    private var hasStarted = false

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !hasStarted else { return }
        hasStarted = true
        handleIncomingShare()
    }

    private func handleIncomingShare() {
        guard let items = extensionContext?.inputItems as? [NSExtensionItem] else {
            finishExtension()
            return
        }

        let group = DispatchGroup()
        var capturedText: String?
        var capturedURL: String?

        let plainTextID = UTType.plainText.identifier // "public.plain-text"
        let urlID = UTType.url.identifier             // "public.url"

        for item in items {
            guard let attachments = item.attachments else { continue }

            for provider in attachments {
                if provider.hasItemConformingToTypeIdentifier(plainTextID) {
                    group.enter()
                    provider.loadItem(forTypeIdentifier: plainTextID, options: nil) { data, _ in
                        defer { group.leave() }
                        if let text = data as? String, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                            capturedText = text.trimmingCharacters(in: .whitespacesAndNewlines)
                        }
                    }
                } else if provider.hasItemConformingToTypeIdentifier(urlID) {
                    group.enter()
                    provider.loadItem(forTypeIdentifier: urlID, options: nil) { data, _ in
                        defer { group.leave() }
                        if let url = data as? URL {
                            capturedURL = url.absoluteString
                        } else if let urlString = data as? String {
                            capturedURL = urlString
                        }
                    }
                }
            }
        }

        group.notify(queue: .global(qos: .userInitiated)) { [weak self] in
            guard let self = self else { return }

            let finalText = capturedText ?? capturedURL
            guard let textToSave = finalText, !textToSave.isEmpty else {
                self.finishExtension()
                return
            }

            self.postNoteToSupabase(selectedText: textToSave, sourceURL: capturedURL) {
                self.finishExtension()
            }
        }
    }

    private func postNoteToSupabase(
        selectedText: String,
        sourceURL: String?,
        completion: @escaping () -> Void
    ) {
        let info = Bundle.main.infoDictionary
        guard
            let rawURL = info?["SupabaseURL"] as? String,
            let apiKey = info?["SupabaseAnonKey"] as? String,
            let endpoint = URL(string: rawURL.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/rest/v1/notes")
        else {
            completion()
            return
        }

        var request = URLRequest(url: endpoint)
        request.httpMethod = "POST"
        request.timeoutInterval = 10
        request.setValue(apiKey, forHTTPHeaderField: "apikey")
        request.setValue("Bearer \(apiKey)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("return=minimal", forHTTPHeaderField: "Prefer")

        var payload: [String: Any] = [
            "selected_text": selectedText,
            "platform": "ios"
        ]
        if let sourceURL = sourceURL, !sourceURL.isEmpty {
            payload["source_url"] = sourceURL
        }

        guard let body = try? JSONSerialization.data(withJSONObject: payload) else {
            completion()
            return
        }
        request.httpBody = body

        URLSession.shared.dataTask(with: request) { _, _, _ in
            completion()
        }.resume()
    }

    private func finishExtension() {
        DispatchQueue.main.async { [weak self] in
            self?.extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
        }
    }
}
