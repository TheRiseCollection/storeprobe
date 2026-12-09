func signUp(e: String, p: String) {
  Auth.auth().createUser(withEmail: e, password: p) { _, _ in }
}
