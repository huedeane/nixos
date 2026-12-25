def shortcut($command; $keys):
  "{3c078156-979c-498b-8990-85f7987dd929}" as $sidebery
  | .commands[$command] |= (. // { initialValue: {}, precedenceList: [] })
  | .commands[$command].precedenceList |=
      (map(select(.id != $sidebery)) + [{ id: $sidebery, installDate: 0, value: { shortcut: $keys }, enabled: true }]);

shortcut("_execute_sidebar_action"; "Ctrl+T")
# Every other key Sidebery sets by default is off; its Ctrl+Space would also block Vimium's leader
| reduce ("activate", "reset_selection", "next_panel", "prev_panel", "new_tab_on_panel", "new_tab_in_group",
    "up", "down", "up_shift", "down_shift") as $command (.; shortcut($command; ""))
