import Foundation

enum Config {
    /// Servidor do financas (Next.js). Para testar com o servidor local, troque por
    /// "http://<IP do Mac>:3000" e libere HTTP em Info.plist (NSAppTransportSecurity).
    static let baseURL = URL(string: "https://financas.deltex.com.br")!
}
