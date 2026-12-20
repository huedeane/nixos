return {
  "roslyn.nvim",
  ft = { "cs" },
  -- The shared LSP keymaps are set up when nvim-lspconfig loads, which nothing else triggers for C#
  before = function()
    require("lze").trigger_load("nvim-lspconfig")
  end,
  after = function()
    require("roslyn").setup({
      filewatching = "auto",
      broad_search = false,
      lock_target = false,
    })

    vim.lsp.config("roslyn", {
      capabilities = require("blink.cmp").get_lsp_capabilities(),
      settings = {
        ["csharp|inlay_hints"] = {
          csharp_enable_inlay_hints_for_implicit_object_creation = true,
          csharp_enable_inlay_hints_for_implicit_variable_types = true,
        },
        ["csharp|code_lens"] = {
          dotnet_enable_references_code_lens = true,
        },
      },
    })
  end,
}
