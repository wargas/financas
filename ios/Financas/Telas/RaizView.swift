import SwiftUI

struct RaizView: View {
    @Environment(Sessao.self) private var sessao
    @Environment(CategoriasStore.self) private var categorias

    var body: some View {
        if sessao.autenticado {
            TabView {
                DashboardView().tabItem { Label("Início", systemImage: "square.grid.2x2") }
                LancamentosView().tabItem { Label("Lançamentos", systemImage: "arrow.left.arrow.right") }
                RelatorioView().tabItem { Label("Relatório", systemImage: "chart.bar.xaxis") }
                PlanejamentoView().tabItem { Label("Planejamento", systemImage: "calendar") }
                MaisView().tabItem { Label("Mais", systemImage: "ellipsis.circle") }
            }
            .task {
                await sessao.carregarUsuario()
                try? await categorias.carregar()
            }
        } else {
            LoginView()
        }
    }
}

struct MaisView: View {
    @Environment(Sessao.self) private var sessao
    @State private var confirmarSaida = false

    var body: some View {
        NavigationStack {
            List {
                Section {
                    NavigationLink { CategoriasView() } label: { Label("Categorias", systemImage: "tag") }
                    NavigationLink { ImportarView() } label: {
                        Label("Importar do Despezzas", systemImage: "square.and.arrow.down")
                    }
                }
                Section {
                    if let u = sessao.usuario {
                        LabeledContent("Conta", value: u.email)
                    }
                    Button("Sair", role: .destructive) { confirmarSaida = true }
                }
                Section {
                    LabeledContent("Servidor", value: Config.baseURL.host() ?? "")
                } footer: {
                    Text("Os dados são os mesmos da versão web.")
                }
            }
            .navigationTitle("Mais")
            .confirmationDialog("Sair da conta?", isPresented: $confirmarSaida, titleVisibility: .visible) {
                Button("Sair", role: .destructive) { Task { await sessao.sair() } }
            }
        }
    }
}
