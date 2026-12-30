/*
This must be a single file with no imports.
*/

const Xendit =
  // @ts-expect-error (not a real file, this points to the build output)
  (await import("./esm-bundled/index.mjs")) as typeof import("./src/public-sdk");
const { XenditComponents, XenditComponentsTest } = Xendit;

const LOCALSTORAGE_KEY = "test_ui_components_sdk_key";
const LOCALSTORAGE_RESUME_KEY = "test_ui_resume";

// document.documentElement.style.setProperty(
//   "--xendit-qr-foreground-color",
//   "#1762ee",
// );
// document.documentElement.style.setProperty(
//   "--xendit-qr-background-color",
//   "#fafafa",
// );
const outer = document.createElement("div");
outer.id = "wrapper";
outer.style.display = "grid";
outer.style.gridTemplateColumns = "1fr 1fr";
outer.style.gridGap = "16px";
document.body.appendChild(outer);

const channelPickerDiv = document.createElement("div");
channelPickerDiv.id = "channel-picker-container";
outer.appendChild(channelPickerDiv);

const controlsDiv = document.createElement("div");
controlsDiv.id = "controls";
outer.appendChild(controlsDiv);

const sdkKeyInput = document.createElement("textarea");
sdkKeyInput.placeholder =
  "Paste components_sdk_key and reload (leave blank to use mock)";
sdkKeyInput.style.width = "100%";
sdkKeyInput.style.whiteSpace = "nowrap";
sdkKeyInput.style.overflow = "hidden";
sdkKeyInput.setAttribute("rows", "1");
sdkKeyInput.oninput = (e) => {
  const target = e.target as HTMLTextAreaElement;
  localStorage.setItem(LOCALSTORAGE_KEY, target.value.trim());
};
sdkKeyInput.onkeypress = (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    location.reload();
  }
};
controlsDiv.appendChild(sdkKeyInput);

const outputEventLog = document.createElement("textarea");
outputEventLog.style.width = "100%";
outputEventLog.setAttribute("rows", "10");
controlsDiv.appendChild(outputEventLog);

const outputChannelPropertiesLog = document.createElement("textarea");
outputChannelPropertiesLog.style.width = "100%";
outputChannelPropertiesLog.setAttribute("rows", "10");
controlsDiv.appendChild(outputChannelPropertiesLog);

const outputBehaviorTree = document.createElement("textarea");
outputBehaviorTree.style.width = "100%";
outputBehaviorTree.setAttribute("rows", "10");
controlsDiv.appendChild(outputBehaviorTree);

const resumeLabel = document.createElement("label");
const resumeCheckbox = document.createElement("input");
resumeCheckbox.type = "checkbox";
resumeCheckbox.checked =
  localStorage.getItem(LOCALSTORAGE_RESUME_KEY) === "true";
resumeCheckbox.addEventListener("change", () => {
  localStorage.setItem(LOCALSTORAGE_RESUME_KEY, String(resumeCheckbox.checked));
  location.reload();
});
resumeLabel.appendChild(resumeCheckbox);
resumeLabel.appendChild(document.createTextNode(" Resume"));
controlsDiv.appendChild(resumeLabel);

const clearButton = document.createElement("button");
clearButton.textContent = "Clear Output";
controlsDiv.appendChild(clearButton);
clearButton.addEventListener("click", () => {
  controlsDiv.querySelectorAll("textarea").forEach((ta) => {
    ta.value = "";
  });
});

const submitButton = document.createElement("button");
submitButton.textContent = "Submit";
controlsDiv.appendChild(submitButton);

const abortButton = document.createElement("button");
abortButton.textContent = "Abort";
controlsDiv.appendChild(abortButton);

const simulateButton = document.createElement("button");
simulateButton.textContent = "Simulate Payment";
controlsDiv.appendChild(simulateButton);

const createActionContainer = document.createElement("button");
createActionContainer.textContent = "Create Action Container";
controlsDiv.appendChild(createActionContainer);
const createActionInstructionsContainer = document.createElement("button");
createActionInstructionsContainer.textContent = "Create Instructions Container";
controlsDiv.appendChild(createActionInstructionsContainer);

const abandonButton = document.createElement("button");
abandonButton.textContent = "Abandon";
controlsDiv.appendChild(abandonButton);

// const { XenditComponents, XenditComponentsTest } = (
//   window as unknown as { Xendit: typeof import("./src/public-sdk") }
// ).Xendit;

let components: import("./src/public-sdk").XenditComponents;
const iframeFieldAppearance: import("./src/public-options-types").IframeAppearanceOptions =
  {
    // inputStyles: {
    //   color: "red",
    // },
    // placeholderStyles: {
    //   color: "blue",
    // },
    fontFace: {
      source: `url(https://assets.xendit.co/payment-session/fonts/proxima-nova/proximanova_regular.ttf) format('woff2')`,
      descriptors: {
        display: "swap",
      },
    },
  };
const savedKey = localStorage.getItem(LOCALSTORAGE_KEY);
const savedResume = localStorage.getItem(LOCALSTORAGE_RESUME_KEY) === "true";
if (savedKey) {
  sdkKeyInput.value = savedKey;
  components = new XenditComponents({
    componentsSdkKey: savedKey,
    hostId: "pd",
    iframeFieldAppearance,
    enablePaylinks: true,
    resume: savedResume,
    logTelemetryEvents: true,
    showSavedPaymentMethods: true,
    enableDigitalWalletProbe: {
      digitalWallet: "GOOGLE_PAY",
      channels: ["MOCK_GOOGLE_PAY_EWALLET"],
      // channels: ["TOUCHNGO"],
    },
    // preloadLocale: "id",
  });
} else {
  components = new XenditComponentsTest({
    iframeFieldAppearance,
    enablePaylinks: true,
    logTelemetryEvents: true,
    showSavedPaymentMethods: true,
    enableDigitalWalletProbe: {
      digitalWallet: "GOOGLE_PAY",
      channels: ["MOCK_GOOGLE_PAY_EWALLET"],
    },
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).sdk = components;

const channelPicker = components.createChannelPickerComponent({
  oneClickQr: true,
});
document.getElementById("channel-picker-container")!.appendChild(channelPicker);

function logEvent(event: Event) {
  const { type, isTrusted, ...rest } = event;
  outputEventLog.value += JSON.stringify({
    type,
    ...rest,
  });
  outputEventLog.value += "\n";
}

components.addEventListener("init", logEvent);

components.addEventListener("submission-ready", logEvent);
components.addEventListener("submission-not-ready", logEvent);

components.addEventListener("submission-begin", logEvent);
components.addEventListener("submission-resume", logEvent);
components.addEventListener("submission-end", logEvent);
components.addEventListener("action-begin", (event) => {
  logEvent(event);
  // if (components.getCurrentChannel()?.channelCode === "MOCK_QR") {
  //   const element = components.createActionContainerComponent({
  //     qrCode: {
  //       qrCodeOnly: true,
  //     },
  //   });
  //   element.style.width = "400px";
  //   document.body.appendChild(element);
  // }
});
components.addEventListener("action-end", logEvent);
components.addEventListener("will-redirect", logEvent);

components.addEventListener("session-complete", logEvent);
components.addEventListener("session-expired-or-canceled", logEvent);

components.addEventListener("session-pending", logEvent);
components.addEventListener("session-not-pending", logEvent);

components.addEventListener("payment-request-created", logEvent);
components.addEventListener("payment-request-discarded", logEvent);

components.addEventListener("payment-token-created", logEvent);
components.addEventListener("payment-token-discarded", logEvent);

components.addEventListener("fatal-error", logEvent);

components.addEventListener("card-bin-changed", logEvent);
components.addEventListener("channel-properties-changed", logEvent);
components.addEventListener("current-channel-changed", logEvent);
components.addEventListener("will-save-payment-method", logEvent);

setInterval(() => {
  const internalState = components.getState();
  const { world, channel, dispatchEvent, sdk, ...bbFlags } =
    internalState.behaviorTree.bb;
  outputChannelPropertiesLog.value = JSON.stringify(
    {
      selectedChannel: internalState.channelCode,
      ...bbFlags,
    },
    null,
    2,
  );
  outputBehaviorTree.value = stringifyBehaviorTree(
    internalState.behaviorTree.root,
    1,
  );
}, 50);

type TreeNodeSingle = { impl: { name: string }; child: TreeNode };
type TreeNode = TreeNodeSingle | (TreeNodeSingle | undefined)[] | undefined;
function stringifyBehaviorTree(tree: TreeNode, depth: number): string {
  if (!tree) {
    return "";
  }
  if (Array.isArray(tree)) {
    return tree
      .map((child) => stringifyBehaviorTree(child, depth + 1))
      .join("");
  }
  return (
    "-".repeat(depth) +
    " " +
    tree.impl.name +
    "\n" +
    stringifyBehaviorTree(tree?.child, depth + 1)
  );
}

submitButton.addEventListener("click", () => {
  components.submit();
});

abortButton.addEventListener("click", () => {
  components.abortSubmission();
});

simulateButton.addEventListener("click", () => {
  components.simulatePayment();
});

createActionContainer.addEventListener("click", () => {
  const element = components.createActionContainerComponent({
    // withCard: true,
    qrCode: {
      // qrCodeOnly: true,
    },
  });
  element.style.width = "400px";
  element.style.minHeight = "10px";
  element.style.border = "2px solid black";
  controlsDiv.appendChild(element);
});
createActionInstructionsContainer.addEventListener("click", () => {
  const element = components.createActionInstructionsComponent();
  element.style.width = "400px";
  element.style.minHeight = "10px";
  element.style.border = "2px solid black";
  controlsDiv.appendChild(element);
});

abandonButton.addEventListener("click", () => {
  window.location.href = "https://www.spacejam.com/1996/";
});
