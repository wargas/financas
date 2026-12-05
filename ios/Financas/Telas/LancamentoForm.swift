import SwiftUI

/// Formulário de criação/edição (sheet). `lancamento == nil` cria um novo.
struct LancamentoForm: View {
    let lancamento: Lancamento?
    let dataPadrao: String
    let aoSalvar: () async -> Void

    @Environment(\.dismiss) private var dismiss
    @Environment(CategoriasStore.self) private var categorias

    @State private var tipo = Tipo.despesa
    @State private var descricao = ""
    @State private var categoriaId: Int?
    @State private var valor: Double?
    @State private var data = Date()
    /// Competência como distância (em meses) da data: acompanha a data quando ela muda.
    @State private var deslocamento = 0
    @State private var recorrente = false
    @State private var meses = 12
    @State private var pago = false
    @State private var observacao = ""
    @State private var aplicarNaSerie = false
    @State private var salvando = false
    @State private var erro: String?
    @State private var confirmarExclusao = false

    private var editando: Bool { lancamento != nil }
    private var daSerie: Bool { lancamento?.daSerie ?? false }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Tipo", selection: $tipo) {
                        Text("Despesa").tag(Tipo.despesa)
                        Text("Receita").tag(Tipo.receita)
                    }
                    .pickerStyle(.segmented)
                    .onChange(of: tipo) { _, novo in
                        if let id = categoriaId, categorias.todas.first(where: { $0.id == id })?.tipo != novo {
                            categoriaId = nil
                        }
                    }
                    TextField("Descrição", text: $descricao)
                    Picker("Categoria", selection: $categoriaId) {
                        Text("Escolher…").tag(Int?.none)
                        ForEach(categorias.doTipo(tipo)) { Text($0.nome).tag(Int?.some($0.id)) }
                    }
                    TextField("Valor (R$)", value: $valor, format: .number.precision(.fractionLength(2)).locale(localeBR))
                        .keyboardType(.decimalPad)
                }

                Section {
                    DatePicker(recorrente && !editando ? "Primeira data" : "Data", selection: $data,
                               displayedComponents: .date)
                        .environment(\.timeZone, fusoBR)
                    Picker("Competência", selection: $deslocamento) {
                        ForEach(opcoesDeslocamento, id: \.self) { n in
                            Text("\(competencia(n).curto) · \(rotuloDeslocamento(n))").tag(n)
                        }
                    }
                } footer: {
                    Text("Mês em que conta no planejamento. Ex.: salário pago no fim do mês anterior → mês seguinte."
                         + (recorrente && !editando ? " Vale para todas as parcelas." : ""))
                }

                if !editando {
                    Section {
                        Toggle("Recorrente (todo mês)", isOn: $recorrente)
                        if recorrente {
                            Stepper("Repetir por \(meses) meses", value: $meses, in: 2...120)
                        }
                    }
                }

                Section {
                    Toggle(tipo == .receita ? "Já foi recebido" : "Já foi pago", isOn: $pago)
                } footer: {
                    if recorrente && !editando { Text("Vale só para a primeira parcela.") }
                }

                Section("Observação") {
                    TextField("Opcional", text: $observacao, axis: .vertical).lineLimit(2...5)
                }

                if daSerie {
                    Section {
                        Toggle("Aplicar às próximas parcelas", isOn: $aplicarNaSerie)
                    } footer: {
                        Text("Descrição, categoria, valor, competência e observação. Datas e status de pagamento não mudam.")
                    }
                }

                if editando {
                    Section {
                        Button("Excluir", role: .destructive) { confirmarExclusao = true }
                    }
                }
            }
            .navigationTitle(editando ? "Editar lançamento" : "Novo lançamento")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Salvar") { Task { await salvar() } }.disabled(salvando)
                }
            }
            .confirmationDialog("Excluir lançamento?", isPresented: $confirmarExclusao, titleVisibility: .visible) {
                if daSerie {
                    Button("Só esta parcela", role: .destructive) { Task { await excluir("este") } }
                    Button("Esta e as próximas", role: .destructive) { Task { await excluir("proximos") } }
                } else {
                    Button("Excluir", role: .destructive) { Task { await excluir("este") } }
                }
            }
            .alertaDeErro($erro)
            .onAppear(perform: preencher)
        }
    }

    private var dataISO: String { Datas.paraISO(data) }
    private func competencia(_ n: Int) -> AnoMes { AnoMes(iso: dataISO).deslocado(n) }
    private var opcoesDeslocamento: [Int] { Array(Set([-2, -1, 0, 1, 2, deslocamento])).sorted() }

    private func preencher() {
        guard let l = lancamento else {
            data = Datas.deISO(dataPadrao)
            return
        }
        tipo = l.tipo
        descricao = l.descricao
        categoriaId = l.categoriaId
        valor = l.valor
        data = Datas.deISO(l.data)
        deslocamento = AnoMes(iso: l.data).distancia(ate: AnoMes(iso: l.competencia))
        recorrente = l.recorrente
        pago = l.pago
        observacao = l.observacao ?? ""
    }

    private func salvar() async {
        guard !descricao.trimmingCharacters(in: .whitespaces).isEmpty else { return erro = "Informe a descrição." }
        guard let categoriaId else { return erro = "Escolha a categoria." }
        guard let valor, valor > 0 else { return erro = "Informe um valor maior que zero." }
        let input = LancamentoInput(
            descricao: descricao, categoriaId: categoriaId, valor: valor, data: dataISO,
            competencia: competencia(deslocamento).chave, recorrente: recorrente,
            meses: recorrente && !editando ? meses : nil, pago: pago,
            observacao: observacao.isEmpty ? nil : observacao,
            aplicarNaSerie: daSerie ? aplicarNaSerie : nil)
        salvando = true
        defer { salvando = false }
        do {
            if let l = lancamento {
                try await API.shared.enviar("PUT", "/api/v1/lancamentos/\(l.id)", corpo: input)
            } else {
                try await API.shared.enviar("POST", "/api/v1/lancamentos", corpo: input)
            }
            await aoSalvar()
            dismiss()
        } catch { erro = error.localizedDescription }
    }

    private func excluir(_ escopo: String) async {
        guard let l = lancamento else { return }
        do {
            try await API.shared.enviar("DELETE", "/api/v1/lancamentos/\(l.id)", query: ["escopo": escopo])
            await aoSalvar()
            dismiss()
        } catch { erro = error.localizedDescription }
    }
}
