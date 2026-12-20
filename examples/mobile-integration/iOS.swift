import Foundation
import UIKit

/// A request, not a privileged connection. Cracknostu asks for user approval.
@MainActor
func openInCracknostu(_ target: URL, completion: @escaping (Bool) -> Void) {
    guard ["http", "https"].contains(target.scheme?.lowercased() ?? ""),
          target.host != nil, target.user == nil, target.password == nil else {
        completion(false)
        return
    }
    var link = URLComponents()
    link.scheme = "cracknostu-api"
    link.host = "open"
    link.queryItems = [URLQueryItem(name: "url", value: target.absoluteString)]
    guard let url = link.url else { completion(false); return }
    UIApplication.shared.open(url, options: [:], completionHandler: completion)
}
