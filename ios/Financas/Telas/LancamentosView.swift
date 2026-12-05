import SwiftUI

enum Visao: String, CaseIterable { case competencia, data }
enum FiltroStatus: String, CaseIterable { case todos, pendentes, pagos }

struct LancamentosView: View {
    @Environment(CategoriasStore.self) private var categorias
    @State private var mes = AnoMes.atual
    @State private var visao = Visao.competencia
    @State private var estado: Estado<[Lancamento]> = .carregando
    @State private var tipo: Tipo?
    @State private var status = FiltroStatus.todos
    @State private var categoriaId: Int?
    @State private var busca = ""
    @State private var editando: Lancamento?
    @State private var novo = false
    @State private var excluir: Lancamento?
    @State private var erro: String?

    var body: some View {
        NavigationStack {
            Carregamento(estado: estado, recarregar: carregar) { todos in
                let daCategoria = todos.filter { categoriaId == nil || $0.categoriaId == categoriaId }
                let visiveis = daCategoria.filter { l in
                    (tipo == nil || l.tipo == tipo)
                        && (status == .todos || (status == .pagos) == l.pago)
                        && (busca.isEmpty || l.descricao.localizedCaseInsensitiveContains(busca)
                            || l.categoriaNome.localizedCaseInsensitiveContains(busca))
                }
                List {
                    Section { Resumo(lancamentos: daCategoria) }
                        .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
                    Section {
                        Picker("Agrupar por", selection: $visao) {
                            Text("Competência").tag(Visao.competencia)
                            Text("Data").tag(Visao.data)
                        }
                        .pickerStyle(.segmented)
                    } footer: {
                        Text(visao == .competencia ? "O que pertence a este mês no planejamento."
                                                   : "O que tem data neste mês.")
                    }
                    if visiveis.isEmpty {
                        ContentUnavailableView("Nenhum lançamento", systemImage: "tray",
                                               description: Text("Toque em + para registrar."))
                    }
                    ForEach(grupos(visiveis), id: \.0) { dia, itens in
                        Section(Datas.formatarDia(dia)) {
                            ForEach(itens) { l in
                                Button { editando = l } label: { LancamentoLinha(l: l) }
                                    .foregroundStyle(.primary)
                                    .swipeActions(edge: .leading) {
                                        Button { Task { await alternarPago(l) } } label: {
                                            Label(l.pago ? "Pendente" : (l.tipo == .receita ? "Recebido" : "Pago"),
                                                  systemImage: l.pago ? "circle" : "checkmark.circle")
                                        }
                                        .tint(l.pago ? .gray : .statusBom)
                                    }
                                    .swipeActions(edge: .trailing) {
                                        Button(role: .destructive) { excluir = l } label: {
                                            Label("Excluir", systemImage: "trash")
                                        }
                                    }
                            }
                        }
                    }
                }
                .refreshable { await carregar() }
                .searchable(text: $busca, prompt: "Buscar")
            }
            .navigationTitle("Lançamentos")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    NavegadorPeriodo(rotulo: mes.nome, anterior: { mes = mes.deslocado(-1) },
                                     proximo: { mes = mes.deslocado(1) })
                }
                ToolbarItem(placement: .topBarLeading) { filtros }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { novo = true } label: { Image(systemName: "plus") }
                        .accessibilityLabel("Novo lançamento")
                }
            }
            .task(id: "\(mes.chave)|\(visao.rawValue)") { await carregar() }
            .sheet(item: $editando) { l in
                LancamentoForm(lancamento: l, dataPadrao: dataPadrao) { await carregar() }
            }
            .sheet(isPresented: $novo) {
                LancamentoForm(lancamento: nil, dataPadrao: dataPadrao) { await carregar() }
            }
            .confirmationDialog("Excluir lançamento?", isPresented: Binding(get: { excluir != nil },
                                                                            set: { if !$0 { excluir = nil } }),
                                titleVisibility: .visible, presenting: excluir) { l in
                if l.daSerie {
                    Button("Só esta parcela", role: .destructive) { Task { await apagar(l, "este") } }
                    Button("Esta e as próximas", role: .destructive) { Task { await apagar(l, "proximos") } }
                } else {
                    Button("Excluir", role: .destructive) { Task { await apagar(l, "este") } }
                }
            }
            .alertaDeErro($erro)
        }
    }

    private var filtros: some View {
        Menu {
            Picker("Tipo", selection: $tipo) {
                Text("Todos os tipos").tag(Tipo?.none)
                ForEach(Tipo.allCases) { Text($0.plural).tag(Tipo?.some($0)) }
            }
            Picker("Status", selection: $status) {
                Text("Todos").tag(FiltroStatus.todos)
                Text("Pendentes").tag(FiltroStatus.pendentes)
                Text("Pagos").tag(FiltroStatus.pagos)
            }
            Picker("Categoria", selection: $categoriaId) {
                Text("Todas as categorias").tag(Int?.none)
                ForEach(categorias.todas.filter { tipo == nil || $0.tipo == tipo }) {
                    Text($0.nome).tag(Int?.some($0.id))
                }
            }
        } label: {
            let ativo = tipo != nil || status != .todos || categoriaId != nil
            Image(systemName: ativo ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle")
        }
        .accessibilityLabel("Filtros")
    }

    /// Novo lançamento: hoje se for o mês atual, senão dia 1º do mês exibido.
    private var dataPadrao: String {
        let hoje = Datas.hojeISO()
        return hoje.hasPrefix(mes.chave) ? hoje : "\(mes.chave)-01"
    }

    private func grupos(_ ls: [Lancamento]) -> [(String, [Lancamento])] {
        Dictionary(grouping: ls, by: \.data).sorted { $0.key < $1.key }.map { ($0.key, $0.value) }
    }

    private func carregar() async {
        if estado.dados == nil { estado = .carregando }
        do {
            estado = .pronto(try await API.shared.get("/api/v1/lancamentos",
                                                      ["mes": mes.chave, "visao": visao.rawValue]))
        } catch {
            if estado.dados == nil { estado = .erro(error.localizedDescription) } else { erro = error.localizedDescription }
        }
    }

    private func alternarPago(_ l: Lancamento) async {
        struct Corpo: Encodable { let pago: Bool }
        do {
            try await API.shared.enviar("PUT", "/api/v1/lancamentos/\(l.id)/pago", corpo: Corpo(pago: !l.pago))
            await carregar()
        } catch { erro = error.localizedDescription }
    }

    private func apagar(_ l: Lancamento, _ escopo: String) async {
        do {
            try await API.shared.enviar("DELETE", "/api/v1/lancamentos/\(l.id)", query: ["escopo": escopo])
            await carregar()
        } catch { erro = error.localizedDescription }
    }
}

private struct Resumo: View {
    let lancamentos: [Lancamento]

    var body: some View {
        let receitas = lancamentos.filter { $0.tipo == .receita }.reduce(0) { $0 + $1.valor }
        let despesas = lancamentos.filter { $0.tipo == .despesa }.reduce(0) { $0 + $1.valor }
        let aPagar = lancamentos.filter { $0.tipo == .despesa && !$0.pago }.reduce(0) { $0 + $1.valor }
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
            Indicador(titulo: "Receitas", valor: receitas.brl)
            Indicador(titulo: "Despesas", valor: despesas.brl)
            Indicador(titulo: "Saldo", valor: (receitas - despesas).brl)
            Indicador(titulo: "Despesas a pagar", valor: aPagar.brl)
        }
    }
}

struct LancamentoLinha: View {
    let l: Lancamento

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: l.pago ? "checkmark.circle.fill" : "circle")
                .foregroundStyle(l.pago ? Color.statusBom : Color.secondary)
                .accessibilityLabel(l.pago ? (l.tipo == .receita ? "Recebido" : "Pago") : "Pendente")
            VStack(alignment: .leading, spacing: 3) {
                Text(l.descricao).lineLimit(1)
                HStack(spacing: 6) {
                    Text(l.categoriaNome).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                    if l.recorrente, let p = l.parcela, let t = l.totalParcelas { Selo(texto: "↻ \(p)/\(t)") }
                    if l.competenciaDiferente { Selo(texto: "comp. \(AnoMes(iso: l.competencia).curto)") }
                }
            }
            Spacer()
            Text("\(l.tipo == .receita ? "+" : "−") \(l.valor.brl)")
                .monospacedDigit()
                .foregroundStyle(l.tipo == .receita ? Color.receita : Color.primary)
        }
    }
}
