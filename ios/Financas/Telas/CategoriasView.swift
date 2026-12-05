import SwiftUI

struct CategoriasView: View {
    @Environment(CategoriasStore.self) private var store
    @State private var editando: Categoria?
    @State private var nova: Tipo?
    @State private var erro: String?

    var body: some View {
        List {
            if store.carregadas && store.todas.isEmpty {
                ContentUnavailableView {
                    Label("Nenhuma categoria", systemImage: "tag")
                } actions: {
                    Button("Criar categorias padrão") { Task { await criarPadrao() } }
                }
            }
            ForEach(Tipo.allCases) { t in
                Section(t.plural) {
                    ForEach(store.doTipo(t)) { c in
                        Button { editando = c } label: {
                            HStack {
                                VStack(alignment: .leading) {
                                    Text(c.nome).foregroundStyle(.primary)
                                    Text("\(c.lancamentos) lançamento(s)").font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                Text(c.metaAnual.brl).font(.subheadline).foregroundStyle(.secondary).monospacedDigit()
                            }
                        }
                        .swipeActions {
                            Button(role: .destructive) { Task { await excluir(c) } } label: {
                                Label("Excluir", systemImage: "trash")
                            }
                        }
                    }
                    Button { nova = t } label: { Label("Nova categoria de \(t.nome.lowercased())", systemImage: "plus") }
                }
            }
        }
        .navigationTitle("Categorias")
        .refreshable { try? await store.carregar() }
        .task { try? await store.carregar() }
        .sheet(item: $editando) { c in CategoriaForm(id: c.id, nome: c.nome, tipo: c.tipo) }
        .sheet(item: $nova) { t in CategoriaForm(id: nil, nome: "", tipo: t) }
        .alertaDeErro($erro)
    }

    private func excluir(_ c: Categoria) async {
        do {
            try await API.shared.enviar("DELETE", "/api/v1/categorias/\(c.id)")
            try await store.carregar()
        } catch { erro = error.localizedDescription }
    }

    private func criarPadrao() async {
        do {
            try await API.shared.enviar("POST", "/api/v1/categorias/padrao")
            try await store.carregar()
        } catch { erro = error.localizedDescription }
    }
}

private struct CategoriaForm: View {
    let id: Int?
    @State var nome: String
    @State var tipo: Tipo
    @Environment(\.dismiss) private var dismiss
    @Environment(CategoriasStore.self) private var store
    @State private var erro: String?

    var body: some View {
        NavigationStack {
            Form {
                TextField("Nome", text: $nome)
                Picker("Tipo", selection: $tipo) {
                    ForEach(Tipo.allCases) { Text($0.nome).tag($0) }
                }
                .pickerStyle(.segmented)
            }
            .navigationTitle(id == nil ? "Nova categoria" : "Editar categoria")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Salvar") { Task { await salvar() } }
                        .disabled(nome.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .alertaDeErro($erro)
        }
        .presentationDetents([.medium])
    }

    private func salvar() async {
        struct Corpo: Encodable { let nome: String; let tipo: Tipo }
        do {
            if let id {
                try await API.shared.enviar("PUT", "/api/v1/categorias/\(id)", corpo: Corpo(nome: nome, tipo: tipo))
            } else {
                try await API.shared.enviar("POST", "/api/v1/categorias", corpo: Corpo(nome: nome, tipo: tipo))
            }
            try await store.carregar()
            dismiss()
        } catch { erro = error.localizedDescription }
    }
}
