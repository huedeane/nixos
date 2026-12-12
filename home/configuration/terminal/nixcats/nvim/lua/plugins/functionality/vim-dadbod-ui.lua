return {
  {
    "vim-dadbod",
    enabled = nixCats('general') or false,
    cmd = { "DB" },
    dep_of = { "vim-dadbod-ui", "vim-dadbod-completion" },
    before = function()
      vim.api.nvim_create_autocmd("SourcePost", {
        group = vim.api.nvim_create_augroup("dadbod_sqlserver_trim", { clear = true }),
        callback = function(args)
          if not args.match:gsub("\\", "/"):match("autoload/db/adapter/sqlserver%.vim$") then return end
          vim.cmd([[
            function! db#adapter#sqlserver#input(url, in) abort
              return db#adapter#sqlserver#interactive(a:url) + ['-W', '-s', "\x1f", '-i', a:in]
            endfunction
          ]])
        end,
      })
      require("features.dbout_grid").setup()
    end,
  },
  {
    "vim-dadbod-completion",
    enabled = nixCats('general') or false,
    ft = { "sql", "mysql", "plsql" },
    on_require = "vim_dadbod_completion",
  },
  {
    "vim-dadbod-ui",
    enabled = nixCats('general') or false,
    cmd = { "DBUI", "DBUIToggle", "DBUIAddConnection", "DBUIFindBuffer" },
    keys = {
      { "<leader>D", "<cmd>DBUIToggle<cr>", desc = "Database UI (dadbod)" },
    },
    before = function()
      vim.g.db_ui_use_nerd_fonts = 1
      vim.g.db_ui_use_nvim_notify = 1
      vim.g.db_ui_save_location = vim.fn.stdpath("data") .. "/db_ui"

      local path = vim.fn.stdpath("data") .. "/dbs.lua"
      local ok, dbs = false, nil
      if vim.uv.fs_stat(path) then
        ok, dbs = pcall(dofile, path)
        if not ok then vim.notify("dbs.lua: " .. tostring(dbs), vim.log.levels.ERROR) end
      end
      if ok and type(dbs) == "table" then
        local expanded = {}
        for _, db in ipairs(dbs) do
          if db.all_databases then
            vim.list_extend(expanded, require("features.dbs_discover")(db))
          else
            if type(db.url) == "function" then db.url = db.url() end
            table.insert(expanded, db)
          end
        end
        vim.g.dbs = expanded
      end
    end,
  },
}
