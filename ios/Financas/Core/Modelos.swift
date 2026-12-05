import Foundation

enum Tipo: String, Codable, CaseIterable, Identifiable, Hashable {
    case receita, despesa
    var id: String { rawValue }
    var nome: String { self == .receita ? "Receita" : "Despesa" }
    var plural: String { self == .receita ? "Receitas" : "Despesas" }
}

struct Usuario: Decodable {
    let id: String
    let nome: String
    let email: String
}

struct Categoria: Decodable, Identifiable, Hashable {
    let id: Int
    let nome: String
    let tipo: Tipo
    let lancamentos: Int
    let metaAnual: Double
}

struct Lancamento: Decodable, Identifiable, Hashable {
    let id: Int
    let data: String // YYYY-MM-DD
    let competencia: String // YYYY-MM
    let descricao: String
    let categoriaId: Int
    let categoriaNome: String
    let tipo: Tipo
    let valor: Double
    let recorrente: Bool
    let serieId: String?
    let parcela: Int?
    let totalParcelas: Int?
    let pago: Bool
    let observacao: String?

    var daSerie: Bool { serieId != nil }
    var competenciaDiferente: Bool { competencia != String(data.prefix(7)) }
}

struct LancamentoInput: Encodable {
    var descricao: String
    var categoriaId: Int
    var valor: Double
    var data: String
    var competencia: String
    var recorrente: Bool
    var meses: Int?
    var pago: Bool
    var observacao: String?
    var aplicarNaSerie: Bool?
}

// MARK: Dashboard

struct TotalTipo: Decodable { let lancado: Double; let pago: Double; let planejado: Double }
struct TotaisMes: Decodable { let receita: TotalTipo; let despesa: TotalTipo }
struct FluxoMes: Decodable, Identifiable { let mes: Int; let receitas: Double; let despesas: Double; var id: Int { mes } }
struct DespesaMeta: Decodable, Identifiable { let id: Int; let nome: String; let lancado: Double; let meta: Double }

struct Dashboard: Decodable {
    let ano: Int
    let mes: Int
    let totais: TotaisMes
    let fluxo: [FluxoMes]
    let despesas: [DespesaMeta]
    let pendentes: [Lancamento]
}

// MARK: Planejamento e relatório

struct LinhaPlano: Decodable, Identifiable {
    let id: Int
    let nome: String
    let tipo: Tipo
    var meses: [Double]
}

struct Plano: Decodable { let ano: Int; var linhas: [LinhaPlano] }

struct CategoriaRelatorio: Decodable, Identifiable, Hashable {
    let id: Int
    let nome: String
    let tipo: Tipo
    let metas: [Double]
    let realizado: [Double]
}

struct Relatorio: Decodable {
    let ano: Int
    /// Mês corrente no ano (1...12); 0 se o ano não começou, 13 se já acabou.
    let mesAtual: Int
    let categorias: [CategoriaRelatorio]
}

// MARK: Importação

struct ConsultaImportacao: Codable, Equatable {
    let de: String
    let ate: String
    let busca: String?
}

struct CompraParcelada: Decodable, Hashable {
    let chave: String
    let titulo: String
    let data: String
    let valor: Double
    let parcelas: Int
}

struct ItemImportacao: Decodable, Identifiable, Hashable {
    let chave: String
    let titulo: String
    let descricao: String?
    let data: String
    let valor: Double
    let tipo: Tipo
    let pago: Bool
    let origem: String?
    let parcela: String?
    let despezzasCategoria: String?
    let natureza: String // normal | transferencia | fatura | saldo_anterior
    let compra: CompraParcelada?
    let jaImportado: Bool
    let importadoAVista: Bool
    let parcelaJaImportada: Bool
    let categoriaSugerida: Int?

    var id: String { chave }
    var rotuloNatureza: String? {
        switch natureza {
        case "transferencia": "Transferência"
        case "fatura": "Pagamento de fatura"
        case "saldo_anterior": "Saldo anterior"
        default: nil
        }
    }
}

struct RespostaImportacao: Decodable { let consulta: ConsultaImportacao; let itens: [ItemImportacao] }

struct PedidoImportacao: Encodable {
    struct Item: Encodable { let chave: String; let categoriaId: Int; let aVista: Bool; let competencia: String }
    let consulta: ConsultaImportacao
    let itens: [Item]
}

struct ResultadoImportacao: Decodable { let importados: Int }
