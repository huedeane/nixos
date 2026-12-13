return {
  "gdshader_lsp",
  enabled = nixCats('godot') or false,
  lsp = {
    filetypes = { 'gdshader', 'gdshaderinc' },
  },
}
