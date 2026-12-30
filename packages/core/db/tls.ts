// Conexão com o MySQL por TLS. O servidor usa o certificado que o próprio MySQL
// gera (CA "MySQL_Server_8.4.13_Auto_Generated_CA_Certificate", válida até
// 21/12/2036, SHA-256 CA:A8:3A:21:…:C8:18:E8): a CA fica fixada aqui. Sem TLS, o
// login com caching_sha2_password falha sempre que o servidor reinicia
// (PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED).
//
// O certificado do servidor não tem o nome do host (é o "Auto_Generated_Server_
// Certificate"), então não se confere o nome: a segurança vem de só aceitar um
// certificado assinado por esta CA, que só existe neste servidor.
//
// Se o MySQL gerar uma CA nova (ex.: diretório de dados recriado), troque o PEM
// abaixo ou defina DATABASE_CA com o PEM novo.
const CA_DO_SERVIDOR = `
-----BEGIN CERTIFICATE-----
MIIDBjCCAe6gAwIBAgIBATANBgkqhkiG9w0BAQsFADA8MTowOAYDVQQDDDFNeVNR
TF9TZXJ2ZXJfOC40LjEzX0F1dG9fR2VuZXJhdGVkX0NBX0NlcnRpZmljYXRlMB4X
DTI2MTIyNDEzNTUwOVoXDTM2MTIyMTEzNTUwOVowPDE6MDgGA1UEAwwxTXlTUUxf
U2VydmVyXzguNC4xM19BdXRvX0dlbmVyYXRlZF9DQV9DZXJ0aWZpY2F0ZTCCASIw
DQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBALBTXxKl4FwZLbQ6c56pDT8+2hb7
Ddx035r0rW7Lp92+kr6/RdhqTtnFztKkH6NGcjIuXVYk+Efif8suwfHp3NNKID/q
Ni/83M+e/SbdPXlgFZ4UnjPkPExzT/bV/ho2+z+W20nCyS9vXgejPcQXr2jpet8z
JnqNgKj7edreDtbbES/g+aMl9No56UIVHTrLcNV6HuZIIHSuHjbM6cgOVhj/Vos0
C/70vBMLvor9SsDIBK2ZKhgS58FCC8VBU+M0tuYxAuqePsp0ZdUkARyAwwJH1HUR
HO+hYbtSlq3TA2PBpci4tC4cN8V3fAsbQZniYSwRWV0+AoC5xzUW8A7zLKMCAwEA
AaMTMBEwDwYDVR0TAQH/BAUwAwEB/zANBgkqhkiG9w0BAQsFAAOCAQEALfBgPlyD
1L2ZK1mJGsQvN1AYTEZoUnD+kjdyN+XN8M7Bu93fkZt33SqzYIEZm4xhEb9fkZJf
lecFbAL17iQXc46YK6hEUqjJDtiLtrgp6G2J+SN4L9O5V0Zi1fMPTwS2GHGRvhNp
LdM70e1R9FgWjN1QE7yiTCUP3j28BszkBrsKnoKK5qGnRIwpVxuMVWUbnyZgTGn6
BQqWjVMCUUwqTIsogqo6Q8i0zFLaoDwNU0TlBHe5d+Pn1q3U/iNBt2M1yH35duSG
giB8K0byVtMX7AMw0HZDaTsesTfurDnVM2HGMHzGjjEdvdC64HutHCoMeULhVS1M
0CZArB++Yj5kLw==
-----END CERTIFICATE-----
`.trim();

/** Para o `ssl` do mysql2 (e do drizzle-kit): o mysql2 não confere o nome do host sem `verifyIdentity`. */
export function opcoesTls() {
  return {
    ca: process.env.DATABASE_CA?.trim() || CA_DO_SERVIDOR,
    rejectUnauthorized: true,
  };
}
