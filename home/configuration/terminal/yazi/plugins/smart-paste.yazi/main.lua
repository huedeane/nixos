--- Paste that asks what to do when a yanked file already exists in the cwd

local get_state = ya.sync(function()
	local paths = {}
	for _, file in pairs(cx.yanked) do
		paths[#paths + 1] = tostring(file.url)
	end
	return paths, cx.yanked.is_cut, tostring(cx.active.current.cwd)
end)

local function basename(path)
	return path:match("([^/]+)/*$")
end

return {
	entry = function()
		local paths, is_cut, cwd = get_state()
		if #paths == 0 then
			return
		end

		local conflicts = {}
		for _, path in ipairs(paths) do
			local dest = cwd .. "/" .. basename(path)
			if dest ~= path and fs.cha(Url(dest), false) then
				conflicts[#conflicts + 1] = basename(path)
			end
		end
		if #conflicts == 0 then
			return ya.emit("paste", {})
		end

		local what = #conflicts == 1 and ('"' .. conflicts[1] .. '"') or (#conflicts .. " existing files")
		local choice = ya.which({
			cands = {
				{ on = "o", desc = "Overwrite " .. what },
				{ on = "k", desc = "Keep both (rename)" },
				{ on = "s", desc = "Skip existing" },
				{ on = "<Esc>", desc = "Cancel" },
			},
		})

		if choice == 1 then
			ya.emit("paste", { force = true })
		elseif choice == 2 then
			ya.emit("paste", {})
		elseif choice == 3 then
			local args = { "--update=none", "--" }
			for _, path in ipairs(paths) do
				args[#args + 1] = path
			end
			args[#args + 1] = cwd .. "/"
			local cmd = is_cut and Command("mv") or Command("cp"):arg("-a")
			local out, err = cmd:arg(args):stderr(Command.PIPED):output()
			if not out or not out.status.success then
				ya.notify({
					title = "Paste",
					content = err and tostring(err) or out.stderr,
					timeout = 5,
					level = "error",
				})
			elseif is_cut then
				ya.emit("unyank", {})
			end
		end
	end,
}
