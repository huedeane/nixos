return {
  { name = "dev", url = "sqlserver://SERVER_NAME/DATABASE_NAME" },

  -- { name = "sql101", server = "SERVER_NAME.domain.com:1433", all_databases = true },

  -- { name = "local", url = "sqlserver://localhost\\SQLEXPRESS/DATABASE_NAME" },

  -- {
  --   name = "dev-sql-login",
  --   url = function()
  --     return "sqlserver://USERNAME:" .. vim.uri_encode(os.getenv("DB_DEV_PASS") or "", "rfc2396")
  --       .. "@SERVER_NAME/DATABASE_NAME"
  --   end,
  -- },
}
