import SwiftUI

@main
struct FinancasApp: App {
    @State private var sessao = Sessao()
    @State private var categorias = CategoriasStore()

    var body: some Scene {
        WindowGroup {
            RaizView()
                .environment(sessao)
                .environment(categorias)
                .environment(\.locale, Locale(identifier: "pt_BR"))
        }
    }
}
