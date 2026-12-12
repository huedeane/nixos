return {
  "fzf-lua",
  after = function()
    local fzf_lua = require("fzf-lua")
    local keymap = require("config.utils").keymap

    local function diff_check(first)
      local function is_file_buffer()
        local name = vim.api.nvim_buf_get_name(0)
        return vim.bo.buftype == "" and name ~= "" and vim.fn.filereadable(name) == 1
      end
      local dir = first and vim.fn.fnamemodify(first, ":h") or vim.fn.expand("%:p:h")
      local cwd = (dir ~= "" and vim.fn.isdirectory(dir) == 1) and dir or nil

      fzf_lua.files({
        prompt = first and ("Diff Check vs " .. vim.fn.fnamemodify(first, ":t") .. "> ") or "Diff Check> ",
        cwd = cwd,
        actions = {
          ["default"] = function(selected, opts)
            if not selected or not selected[1] then return end
            local path = require("fzf-lua.path")
            local function resolve(entry)
              local file = path.entry_to_file(entry, opts).path
              if opts.cwd and not path.is_absolute(file) then
                file = path.join({ opts.cwd, file })
              end
              return file
            end
            local function open_pair(a, b)
              vim.cmd("tabedit " .. vim.fn.fnameescape(a))
              vim.cmd("vert diffsplit " .. vim.fn.fnameescape(b))
            end

            if first then
              open_pair(first, resolve(selected[1]))
            elseif #selected >= 2 then
              open_pair(resolve(selected[1]), resolve(selected[2]))
            elseif is_file_buffer() then
              open_pair(vim.api.nvim_buf_get_name(0), resolve(selected[1]))
            else
              local picked = resolve(selected[1])
              vim.schedule(function() diff_check(picked) end)
            end
          end,
        },
      })
    end

    keymap({
      { "n", "<leader>fb", function() fzf_lua.buffers() end,   desc = "Buffer (fzf-lua)" },
      { "n", "<leader>ff", function() fzf_lua.files() end,     desc = "File (fzf-lua)" },
      { "n", "<leader>fF", function() fzf_lua.live_grep() end, desc = "Grep File (fzf-lua)" },
      { "n", "<leader>fd", function() diff_check() end, desc = "Diff Check" },
    })

    fzf_lua.setup({
      "telescope",
      fzf_colors = true,
      winopts = {
        border = "rounded",
      },
    })
  end,
}
