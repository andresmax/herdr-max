import QtQuick
import Quickshell.Io
import qs.Commons
import qs.Ui

// Herdr's agents in the bar: how many are working, and how many are blocked on you.
// It reads `herdr-app ls` every 3 seconds (about 4ms) and hides itself when no agent is
// working or blocked, or when Herdr isn't running. A click brings Herdr forward on the
// first blocked agent, else the first working one.
BarWidget {
  id: root
  moduleName: "herdr-max.agents"

  property int working: 0
  property int blocked: 0
  property string target: ""

  visible: working + blocked > 0
  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  function apply(text) {
    let w = 0, b = 0, firstWorking = "", firstBlocked = ""
    try {
      const data = JSON.parse(text)
      for (const space of data.spaces || [])
        for (const tab of space.tabs || [])
          for (const term of tab.terminals || []) {
            if (!term.app) continue
            const id = String(term.terminal || "")
            if (term.status === "working") { w++; if (!firstWorking) firstWorking = id }
            else if (term.status === "blocked") { b++; if (!firstBlocked) firstBlocked = id }
          }
    } catch (e) {}
    root.working = w
    root.blocked = b
    // Only ever a terminal id like t12; it goes into a command line.
    const pick = firstBlocked || firstWorking
    root.target = /^t[0-9]+$/.test(pick) ? pick : ""
  }

  function show() {
    if (!root.bar) return
    // Hyprland's Lua dispatch first, then the older form.
    let cmd = "hyprctl dispatch 'hl.dsp.focus({ window = \"class:herdr-app\" })' >/dev/null 2>&1"
      + " || hyprctl dispatch focuswindow class:herdr-app >/dev/null 2>&1"
    if (root.target) cmd += "; herdr-app do agent.focus '{\"terminal\":\"" + root.target + "\"}'"
    root.bar.run(cmd)
  }

  Process {
    id: listing
    command: ["herdr-app", "ls"]
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: root.apply(text)
    }
  }

  Timer {
    interval: 3000
    running: true
    repeat: true
    triggeredOnStart: true
    onTriggered: if (!listing.running) listing.running = true
  }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    active: root.blocked > 0
    text: root.blocked > 0
      ? "\u{F0026} " + I18n.formatNumber(root.blocked) + "  \u{F0B46} " + I18n.formatNumber(root.working)
      : "\u{F0B46} " + I18n.formatNumber(root.working)
    tooltipText: strings.t("tooltip").arg(I18n.formatNumber(root.working)).arg(I18n.formatNumber(root.blocked))
    onPressed: root.show()
  }
}
