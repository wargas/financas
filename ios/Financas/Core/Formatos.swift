import Foundation

let localeBR = Locale(identifier: "pt_BR")
let fusoBR = TimeZone(identifier: "America/Sao_Paulo")!

extension Double {
    var brl: String { formatted(.currency(code: "BRL").locale(localeBR)) }
    /// "R$ 1,4 mil", "R$ 2,3 mi" (a notação compacta nativa só existe a partir do iOS 18).
    var brlCompacto: String {
        let (divisor, sufixo): (Double, String) = abs(self) >= 1_000_000 ? (1_000_000, " mi")
            : abs(self) >= 1_000 ? (1_000, " mil") : (1, "")
        let n = (self / divisor).formatted(.number.precision(.fractionLength(0...1)).locale(localeBR))
        return "R$ \(n)\(sufixo)"
    }
}

let MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"]
let MESES_LONGOS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
                    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"]

/// Mês do calendário (mes 1...12).
struct AnoMes: Hashable, Comparable {
    var ano: Int
    var mes: Int

    static var atual: AnoMes { AnoMes(iso: Datas.hojeISO()) }

    init(ano: Int, mes: Int) { self.ano = ano; self.mes = mes }
    /// "YYYY-MM" ou "YYYY-MM-DD".
    init(iso: String) {
        let p = iso.split(separator: "-").map { Int($0) ?? 1 }
        ano = p[0]; mes = p.count > 1 ? p[1] : 1
    }

    var chave: String { String(format: "%04d-%02d", ano, mes) }
    var nome: String { "\(MESES_LONGOS[mes - 1]) de \(ano)" }
    var curto: String { "\(MESES[mes - 1].lowercased())/\(ano)" }

    func deslocado(_ n: Int) -> AnoMes {
        let total = ano * 12 + (mes - 1) + n
        return AnoMes(ano: Int(floor(Double(total) / 12)), mes: ((total % 12) + 12) % 12 + 1)
    }

    /// Meses de `self` até `outro`.
    func distancia(ate outro: AnoMes) -> Int { (outro.ano * 12 + outro.mes) - (ano * 12 + mes) }

    static func < (a: AnoMes, b: AnoMes) -> Bool { (a.ano, a.mes) < (b.ano, b.mes) }
}

enum Datas {
    static let calendario: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = fusoBR
        c.locale = localeBR
        return c
    }()

    private static let iso: DateFormatter = {
        let f = DateFormatter()
        f.calendar = calendario
        f.timeZone = fusoBR
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static func hojeISO() -> String { iso.string(from: Date()) }
    static func paraISO(_ d: Date) -> String { iso.string(from: d) }
    static func deISO(_ s: String) -> Date { iso.date(from: s) ?? Date() }
    static func somarDias(_ s: String, _ n: Int) -> String {
        paraISO(calendario.date(byAdding: .day, value: n, to: deISO(s))!)
    }

    /// "30/11/2026"
    static func formatar(_ s: String) -> String {
        let p = s.split(separator: "-")
        return p.count == 3 ? "\(p[2])/\(p[1])/\(p[0])" : s
    }

    /// "seg., 30 de nov."
    static func formatarDia(_ s: String) -> String {
        deISO(s).formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated).locale(localeBR))
    }
}

/// Rótulo da competência relativo à data ("mês seguinte" etc.).
func rotuloDeslocamento(_ n: Int) -> String {
    switch n {
    case -1: "mês anterior"
    case 0: "mês da data"
    case 1: "mês seguinte"
    default: n > 0 ? "\(n) meses depois" : "\(-n) meses antes"
    }
}
