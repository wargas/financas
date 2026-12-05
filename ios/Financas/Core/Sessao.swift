import Foundation
import Observation

@MainActor
@Observable
final class Sessao {
    private(set) var token: String?
    private(set) var usuario: Usuario?

    init() {
        token = Keychain.ler()
        API.shared.token = token
        API.shared.aoExpirar = { [weak self] in self?.encerrar() }
    }

    var autenticado: Bool { token != nil }

    func entrar(email: String, senha: String) async throws {
        let novo = try await API.shared.entrar(email: email, senha: senha)
        API.shared.token = novo
        usuario = try await API.shared.get("/api/v1/eu")
        Keychain.salvar(novo)
        token = novo
    }

    /// Confere o token salvo e carrega o usuário.
    func carregarUsuario() async {
        guard token != nil, usuario == nil else { return }
        usuario = try? await API.shared.get("/api/v1/eu")
    }

    func sair() async {
        await API.shared.sair()
        encerrar()
    }

    private func encerrar() {
        Keychain.apagar()
        API.shared.token = nil
        token = nil
        usuario = nil
    }
}

/// Categorias do usuário, compartilhadas entre as telas.
@MainActor
@Observable
final class CategoriasStore {
    private(set) var todas: [Categoria] = []
    private(set) var carregadas = false

    func carregar() async throws {
        todas = try await API.shared.get("/api/v1/categorias")
        carregadas = true
    }

    func doTipo(_ tipo: Tipo) -> [Categoria] { todas.filter { $0.tipo == tipo } }
    func nome(_ id: Int?) -> String? { todas.first { $0.id == id }?.nome }
}
