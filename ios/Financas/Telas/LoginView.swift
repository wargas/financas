import SwiftUI

struct LoginView: View {
    @Environment(Sessao.self) private var sessao
    @State private var email = ""
    @State private var senha = ""
    @State private var entrando = false
    @State private var erro: String?
    @FocusState private var campo: Campo?

    enum Campo { case email, senha }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(spacing: 8) {
                        Image(systemName: "chart.pie.fill").font(.system(size: 44)).foregroundStyle(.tint)
                        Text("Finanças").font(.title.bold())
                        Text("Planejador anual").foregroundStyle(.secondary)
                    }
                    .frame(maxWidth: .infinity)
                    .listRowBackground(Color.clear)
                }
                Section {
                    TextField("E-mail", text: $email)
                        .textContentType(.username)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .focused($campo, equals: .email)
                        .submitLabel(.next)
                        .onSubmit { campo = .senha }
                    SecureField("Senha", text: $senha)
                        .textContentType(.password)
                        .focused($campo, equals: .senha)
                        .submitLabel(.go)
                        .onSubmit(entrar)
                }
                Section {
                    Button(action: entrar) {
                        HStack {
                            Spacer()
                            if entrando { ProgressView() } else { Text("Entrar").bold() }
                            Spacer()
                        }
                    }
                    .disabled(entrando || email.isEmpty || senha.isEmpty)
                } footer: {
                    Text("Use a mesma conta da versão web. Para criar conta, use o site.")
                }
            }
            .alertaDeErro($erro)
        }
    }

    private func entrar() {
        guard !email.isEmpty, !senha.isEmpty else { return }
        entrando = true
        Task {
            defer { entrando = false }
            do { try await sessao.entrar(email: email.trimmingCharacters(in: .whitespaces), senha: senha) }
            catch { erro = error.localizedDescription }
        }
    }
}
