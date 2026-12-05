import Foundation

struct ErroAPI: LocalizedError {
    let mensagem: String
    var naoAutorizado = false
    var errorDescription: String? { mensagem }
}

/// Cliente da API JSON do financas (/api/v1). Autentica com `Authorization: Bearer <token>`.
@MainActor
final class API {
    static let shared = API()

    var token: String?
    /// Chamado quando o servidor responde 401 (token expirado ou revogado).
    var aoExpirar: (() -> Void)?

    private let decoder = JSONDecoder()
    private let encoder = JSONEncoder()

    func get<T: Decodable>(_ caminho: String, _ query: [String: String?] = [:]) async throws -> T {
        let (data, _) = try await requisitar("GET", caminho, query: query)
        return try decodificar(data)
    }

    @discardableResult
    func enviar<T: Decodable>(_ metodo: String, _ caminho: String, corpo: (any Encodable)? = nil,
                              query: [String: String?] = [:]) async throws -> T {
        let (data, _) = try await requisitar(metodo, caminho, query: query, corpo: corpo)
        return try decodificar(data)
    }

    func enviar(_ metodo: String, _ caminho: String, corpo: (any Encodable)? = nil,
                query: [String: String?] = [:]) async throws {
        _ = try await requisitar(metodo, caminho, query: query, corpo: corpo)
    }

    /// Login por e-mail e senha (better-auth). O token vem no header `set-auth-token`.
    func entrar(email: String, senha: String) async throws -> String {
        struct Credenciais: Encodable { let email: String; let password: String }
        let (_, resposta) = try await requisitar(
            "POST", "/api/auth/sign-in/email",
            corpo: Credenciais(email: email, password: senha), autenticado: false)
        guard let token = resposta.value(forHTTPHeaderField: "set-auth-token"), !token.isEmpty else {
            throw ErroAPI(mensagem: "O servidor não devolveu o token de sessão.")
        }
        return token
    }

    func sair() async {
        _ = try? await requisitar("POST", "/api/auth/sign-out", corpo: [String: String]())
    }

    // MARK: -

    private func requisitar(_ metodo: String, _ caminho: String, query: [String: String?] = [:],
                            corpo: (any Encodable)? = nil,
                            autenticado: Bool = true) async throws -> (Data, HTTPURLResponse) {
        var componentes = URLComponents(url: Config.baseURL.appending(path: caminho),
                                        resolvingAgainstBaseURL: false)!
        let itens = query.compactMap { k, v in v.map { URLQueryItem(name: k, value: $0) } }
        if !itens.isEmpty { componentes.queryItems = itens }

        var req = URLRequest(url: componentes.url!)
        req.httpMethod = metodo
        req.timeoutInterval = 30
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if autenticado, let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let corpo {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try encoder.encode(corpo)
        }

        let data: Data
        let resposta: URLResponse
        do {
            (data, resposta) = try await URLSession.shared.data(for: req)
        } catch {
            throw ErroAPI(mensagem: "Sem conexão com o servidor. Verifique a internet.")
        }
        guard let http = resposta as? HTTPURLResponse else { throw ErroAPI(mensagem: "Resposta inválida.") }
        guard (200..<300).contains(http.statusCode) else {
            let mensagem = Self.mensagemDeErro(data) ?? "Erro \(http.statusCode) no servidor."
            if http.statusCode == 401 && autenticado {
                aoExpirar?()
                throw ErroAPI(mensagem: mensagem, naoAutorizado: true)
            }
            throw ErroAPI(mensagem: mensagem)
        }
        return (data, http)
    }

    private func decodificar<T: Decodable>(_ data: Data) throws -> T {
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            #if DEBUG
            print("Falha ao decodificar \(T.self):", error)
            #endif
            throw ErroAPI(mensagem: "Resposta inesperada do servidor.")
        }
    }

    /// `{ erro }` da API do app ou `{ message }` do better-auth.
    private static func mensagemDeErro(_ data: Data) -> String? {
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        return (json["erro"] as? String) ?? (json["message"] as? String)
    }
}

/// Corpo vazio para respostas 204.
struct Vazio: Decodable {}
