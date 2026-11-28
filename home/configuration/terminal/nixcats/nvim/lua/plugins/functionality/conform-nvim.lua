return {
  "conform.nvim",
  enabled = nixCats('general') or false,
  event = { "BufWritePre" },
  after = function()
    require("conform").setup({
      formatters_by_ft = {
        javascript = { "prettierd" },
        javascriptreact = { "prettierd" },
        typescript = { "prettierd" },
        typescriptreact = { "prettierd" },
        css = { "prettierd" },
        html = { "prettierd" },
        json = { "prettierd" },
      },
      formatters = {
        -- Fallback style for projects without their own .prettierrc / package.json "prettier" key
        prettierd = {
          env = { PRETTIERD_DEFAULT_CONFIG = nixCats.configDir .. "/prettierrc.json" },
        },
      },
      format_on_save = {
        timeout_ms = 500,
        lsp_format = "fallback",
      },
    })
  end,
}
