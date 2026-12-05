import SwiftUI

struct PlanejamentoView: View {
    @State private var ano = AnoMes.atual.ano
    @State private var estado: Estado<Plano> = .carregando

    var body: some View {
        NavigationStack {
            Carregamento(estado: estado, recarregar: carregar) { plano in
                let total = { (t: Tipo) in plano.linhas.filter { $0.tipo == t }.reduce(0) { $0 + $1.meses.reduce(0, +) } }
                List {
                    Section {
                        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                            Indicador(titulo: "Receitas no ano", valor: total(.receita).brl)
                            Indicador(titulo: "Despesas no ano", valor: total(.despesa).brl)
                        }
                        Indicador(titulo: "Saldo planejado", valor: (total(.receita) - total(.despesa)).brl)
                    }
                    .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)

                    ForEach(Tipo.allCases) { t in
                        Section(t.plural) {
                            ForEach(plano.linhas.filter { $0.tipo == t }) { l in
                                NavigationLink {
                                    MetasCategoriaView(ano: plano.ano, linha: l) { await carregar() }
                                } label: {
                                    LabeledContent(l.nome, value: l.meses.reduce(0, +).brl)
                                        .monospacedDigit()
                                }
                            }
                        }
                    }
                }
                .refreshable { await carregar() }
            }
            .navigationTitle("Planejamento")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    NavegadorPeriodo(rotulo: String(ano), anterior: { ano -= 1 }, proximo: { ano += 1 })
                }
            }
            .task(id: ano) { await carregar() }
        }
    }

    private func carregar() async {
        if estado.dados == nil { estado = .carregando }
        do { estado = .pronto(try await API.shared.get("/api/v1/planejamento", ["ano": String(ano)])) }
        catch { if estado.dados == nil { estado = .erro(error.localizedDescription) } }
    }
}

/// Metas de uma categoria nos 12 meses; cada valor é salvo ao sair do campo.
struct MetasCategoriaView: View {
    let ano: Int
    let aoMudar: () async -> Void
    @State private var linha: LinhaPlano
    @State private var valores: [Double?]
    @State private var erro: String?
    @FocusState private var foco: Int?

    init(ano: Int, linha: LinhaPlano, aoMudar: @escaping () async -> Void) {
        self.ano = ano
        self.aoMudar = aoMudar
        _linha = State(initialValue: linha)
        _valores = State(initialValue: linha.meses.map { $0 })
    }

    var body: some View {
        List {
            Section {
                ForEach(0..<12, id: \.self) { i in
                    HStack {
                        Text(MESES_LONGOS[i])
                        Spacer()
                        TextField("0,00", value: $valores[i],
                                  format: .number.precision(.fractionLength(2)).locale(localeBR))
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                            .monospacedDigit()
                            .frame(maxWidth: 140)
                            .focused($foco, equals: i)
                    }
                    .swipeActions(edge: .trailing) {
                        if i < 11 {
                            Button { Task { await repetir(de: i) } } label: {
                                Label("Repetir até Dez", systemImage: "arrow.down.to.line")
                            }
                            .tint(.accentColor)
                        }
                    }
                    .contextMenu {
                        if i < 11 {
                            Button { Task { await repetir(de: i) } } label: {
                                Label("Repetir de \(MESES[i + 1]) a Dez", systemImage: "arrow.down.to.line")
                            }
                        }
                    }
                }
            } footer: {
                Text("Deslize um mês para a esquerda (ou toque e segure) para repetir o valor nos meses seguintes.")
            }
            Section {
                LabeledContent("Total do ano", value: valores.reduce(0) { $0 + ($1 ?? 0) }.brl).monospacedDigit()
            }
        }
        .navigationTitle(linha.nome)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("OK") { foco = nil }
            }
        }
        .onChange(of: foco) { anterior, _ in
            if let i = anterior { Task { await salvar(meses: [i], valor: valores[i] ?? 0) } }
        }
        .onDisappear { Task { await aoMudar() } }
        .alertaDeErro($erro)
    }

    private func salvar(meses: [Int], valor: Double) async {
        guard valor >= 0 else { return erro = "O valor não pode ser negativo." }
        if meses.allSatisfy({ linha.meses[$0] == valor }) { return }
        struct Corpo: Encodable { let categoriaId: Int; let ano: Int; let meses: [Int]; let valor: Double }
        do {
            try await API.shared.enviar("PUT", "/api/v1/planejamento/metas",
                                        corpo: Corpo(categoriaId: linha.id, ano: ano, meses: meses.map { $0 + 1 },
                                                     valor: valor))
            for m in meses { linha.meses[m] = valor }
        } catch {
            for m in meses { valores[m] = linha.meses[m] }
            erro = error.localizedDescription
        }
    }

    private func repetir(de i: Int) async {
        foco = nil
        let valor = valores[i] ?? 0
        let destinos = Array((i + 1)..<12)
        for m in destinos { valores[m] = valor }
        await salvar(meses: destinos, valor: valor)
    }
}
