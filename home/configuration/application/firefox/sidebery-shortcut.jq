.commands._execute_sidebar_action |= (. // { initialValue: {}, precedenceList: [] })
| .commands._execute_sidebar_action.precedenceList |=
    (map(select(.id != "{3c078156-979c-498b-8990-85f7987dd929}"))
    + [{ id: "{3c078156-979c-498b-8990-85f7987dd929}", installDate: 0, value: { shortcut: "Ctrl+T" }, enabled: true }])
