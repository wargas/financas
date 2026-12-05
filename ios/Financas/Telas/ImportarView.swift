import SwiftUI

/// Escolhas do usuário para um item a importar.
private struct Escolha {
    var selecionado: Bool
    var categoriaId: Int?
    var aVista: Bool
    var deslocamento = 0
}

struct ImportarView: View {
    enum Modo: String { case dia, busca }

    @Environment(CategoriasStore.self) private var categorias
    @State private var modo = Modo.dia
    @State private var dia = Date()
    @State private var busca = ""
    @State private var de = Datas.deISO("\(AnoMes.atual.ano)-01-01")
    @State private var ate = Datas.deISO("\(AnoMes.atual.ano)-12-31")
    @State private var resposta: RespostaImportacao?
    @State private var escolhas: [String: Escolha] = [:]
    @State private var carregando = false
    @State private var importando = false
    @State private var erro: String?
    @State private var aviso: String?

    var body: some View {
        List {
            Section {
                Picker("Modo", selection: $modo) {
                    Text("Por dia").tag(Modo.dia)
                    Text("Por descrição").tag(Modo.busca)
                }
                .pickerStyle(.segmented)
                if modo == .dia {
                    HStack {
                        Button { mudarDia(-1) } label: { Image(systemName: "chevron.left") }.buttonStyle(.borderless)
                        DatePicker("Dia", selection: $dia, displayedComponents: .date)
                            .environment(\.timeZone, fusoBR)
                        Button { mudarDia(1) } label: { Image(systemName: "chevron.right") }.buttonStyle(.borderless)
                    }
                } else {
                    TextField("Trecho da descrição (ex.: mercado)", text: $busca)
                        .submitLabel(.search).onSubmit { Task { await buscar() } }
                    DatePicker("De", selection: $de, displayedComponents: .date).environment(\.timeZone, fusoBR)
                    DatePicker("Até", selection: $ate, displayedComponents: .date).environment(\.timeZone, fusoBR)
                    Button("Buscar") { Task { await buscar() } }
                        .disabled(busca.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }

            if carregando {
                Section { HStack { Spacer(); ProgressView(); Spacer() } }
            } else if let r = resposta {
                let ja = r.itens.filter(\.jaImportado).count
                Section {
                    if r.itens.isEmpty {
                        Text("Nenhum lançamento encontrado no Despezzas.").foregroundStyle(.secondary)
                    }
                    ForEach(Array(r.itens.enumerated()), id: \.element.chave) { indice, item in
                        ItemLinha(item: item, escolha: binding(item), categorias: categorias.doTipo(item.tipo),
                                  nomeCategoria: categorias.nome(escolhas[item.chave]?.categoriaId))
                            .contextMenu {
                                if !item.jaImportado {
                                    Button { repetirAbaixo(indice, campo: .categoria) } label: {
                                        Label("Repetir categoria abaixo", systemImage: "arrow.down.to.line")
                                    }
                                    Button { repetirAbaixo(indice, campo: .competencia) } label: {
                                        Label("Repetir competência abaixo", systemImage: "arrow.down.to.line")
                                    }
                                }
                            }
                    }
                } header: {
                    Text("\(r.itens.count) no Despezzas · \(ja) já importado(s)")
                } footer: {
                    Text("Transferências e pagamentos de fatura vêm desmarcados. Toque e segure um item para repetir a categoria ou a competência nos de baixo.")
                }
            }
        }
        .navigationTitle("Importar")
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom) {
            let n = escolhas.values.filter(\.selecionado).count
            if resposta != nil && n > 0 {
                Button { Task { await importar() } } label: {
                    Label(importando ? "Importando…" : "Importar \(n) selecionado(s)",
                          systemImage: "square.and.arrow.down")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(importando)
                .padding()
                .background(.bar)
            }
        }
        .task(id: modo == .dia ? Datas.paraISO(dia) : "busca") { if modo == .dia { await carregar(["dia": Datas.paraISO(dia)]) } }
        .alertaDeErro($erro)
        .alert(aviso ?? "", isPresented: Binding(get: { aviso != nil }, set: { if !$0 { aviso = nil } })) {
            Button("OK", role: .cancel) {}
        }
    }

    private func mudarDia(_ n: Int) { dia = Datas.deISO(Datas.somarDias(Datas.paraISO(dia), n)) }

    private func buscar() async {
        await carregar(["busca": busca, "de": Datas.paraISO(de), "ate": Datas.paraISO(ate)])
    }

    private func carregar(_ query: [String: String?]) async {
        carregando = true
        defer { carregando = false }
        do {
            let r: RespostaImportacao = try await API.shared.get("/api/v1/importacao", query)
            resposta = r
            escolhas = Dictionary(uniqueKeysWithValues: r.itens.map { i in
                (i.chave, Escolha(selecionado: i.natureza == "normal" && !i.jaImportado,
                                  categoriaId: i.categoriaSugerida,
                                  aVista: i.compra != nil && !i.parcelaJaImportada))
            })
        } catch {
            resposta = nil
            erro = error.localizedDescription
        }
    }

    private func binding(_ item: ItemImportacao) -> Binding<Escolha> {
        Binding(get: { escolhas[item.chave] ?? Escolha(selecionado: false, aVista: false) },
                set: { escolhas[item.chave] = $0 })
    }

    enum Campo { case categoria, competencia }

    /// Copia categoria (mesmo tipo) ou competência deste item para os itens abaixo ainda não importados.
    private func repetirAbaixo(_ indice: Int, campo: Campo) {
        guard let itens = resposta?.itens, let origem = escolhas[itens[indice].chave] else { return }
        var n = 0
        for item in itens.dropFirst(indice + 1) where !item.jaImportado {
            if campo == .categoria {
                guard item.tipo == itens[indice].tipo else { continue }
                escolhas[item.chave]?.categoriaId = origem.categoriaId
            } else {
                escolhas[item.chave]?.deslocamento = origem.deslocamento
            }
            n += 1
        }
        aviso = n == 0 ? "Nenhum item abaixo para receber este valor." : "Aplicado a \(n) item(ns) abaixo."
    }

    private func importar() async {
        guard let r = resposta else { return }
        let escolhidos = r.itens.filter { escolhas[$0.chave]?.selecionado == true }
        let semCategoria = escolhidos.filter { escolhas[$0.chave]?.categoriaId == nil }
        if !semCategoria.isEmpty { return erro = "Escolha a categoria de \(semCategoria.count) item(ns) selecionado(s)." }
        let pedido = PedidoImportacao(consulta: r.consulta, itens: escolhidos.map { i in
            let e = escolhas[i.chave]!
            let data = e.aVista ? (i.compra?.data ?? i.data) : i.data
            return .init(chave: i.chave, categoriaId: e.categoriaId!, aVista: e.aVista && i.compra != nil,
                         competencia: AnoMes(iso: data).deslocado(e.deslocamento).chave)
        })
        importando = true
        defer { importando = false }
        do {
            let res: ResultadoImportacao = try await API.shared.enviar("POST", "/api/v1/importacao", corpo: pedido)
            aviso = "\(res.importados) lançamento(s) importado(s)."
            let query: [String: String?] = r.consulta.busca.map { ["busca": $0, "de": r.consulta.de, "ate": r.consulta.ate] }
                ?? ["dia": r.consulta.de]
            await carregar(query)
        } catch { erro = error.localizedDescription }
    }
}

private struct ItemLinha: View {
    let item: ItemImportacao
    @Binding var escolha: Escolha
    let categorias: [Categoria]
    let nomeCategoria: String?

    var body: some View {
        let aVista = escolha.aVista && item.compra != nil
        let data = aVista ? item.compra!.data : item.data
        let valor = aVista ? item.compra!.valor : item.valor
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 10) {
                Button { escolha.selecionado.toggle() } label: {
                    Image(systemName: escolha.selecionado ? "checkmark.circle.fill" : "circle").font(.title3)
                }
                .buttonStyle(.borderless)
                .disabled(item.jaImportado)
                .accessibilityLabel(escolha.selecionado ? "Selecionado" : "Não selecionado")
                VStack(alignment: .leading, spacing: 3) {
                    Text(aVista ? "\(item.compra!.titulo) (\(item.compra!.parcelas)x)" : item.titulo).lineLimit(2)
                    HStack(spacing: 6) {
                        Text(Datas.formatar(data))
                        if let o = item.origem { Text("· \(o)").lineLimit(1) }
                    }
                    .font(.caption).foregroundStyle(.secondary)
                    HStack(spacing: 4) {
                        if let p = item.parcela, !aVista { Selo(texto: p) }
                        if item.jaImportado { Selo(texto: item.importadoAVista ? "Compra já importada à vista" : "Já importado") }
                        if let n = item.rotuloNatureza { Selo(texto: n) }
                    }
                }
                Spacer()
                Text("\(item.tipo == .receita ? "+" : "−") \(valor.brl)").monospacedDigit()
            }
            if !item.jaImportado {
                HStack {
                    Menu {
                        Picker("Categoria", selection: $escolha.categoriaId) {
                            Text("Escolher…").tag(Int?.none)
                            ForEach(categorias) { Text($0.nome).tag(Int?.some($0.id)) }
                        }
                    } label: {
                        Label(nomeCategoria ?? "Categoria…", systemImage: "tag")
                            .foregroundStyle(nomeCategoria == nil ? Color.statusCritico : Color.accentColor)
                    }
                    Spacer()
                    Menu {
                        Picker("Competência", selection: $escolha.deslocamento) {
                            ForEach(-2...2, id: \.self) { n in
                                Text("\(AnoMes(iso: data).deslocado(n).curto) · \(rotuloDeslocamento(n))").tag(n)
                            }
                        }
                    } label: {
                        Label("comp. \(AnoMes(iso: data).deslocado(escolha.deslocamento).curto)", systemImage: "calendar")
                    }
                }
                .font(.caption)
                if item.compra != nil {
                    Toggle("Importar a compra inteira à vista", isOn: $escolha.aVista)
                        .font(.caption)
                        .disabled(item.parcelaJaImportada)
                    if item.parcelaJaImportada {
                        Text("Outra parcela desta compra já foi importada sozinha.").font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }
            }
        }
        .opacity(item.jaImportado ? 0.55 : 1)
        .padding(.vertical, 2)
    }
}
