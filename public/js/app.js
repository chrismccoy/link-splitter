"use strict";

document.addEventListener("DOMContentLoaded", () => {
  initializeDynamicForm(".createForm");
  initializeDynamicForm(".editForm");
  initializeGlobalListeners();
  initializeModal();
});

function initializeGlobalListeners() {
  document.body.addEventListener("click", (e) => {
    const restoreBtn = e.target.closest(".restore-btn");
    if (restoreBtn) {
      const actionUrl = restoreBtn.dataset.action;
      if (!actionUrl) return;

      const tempForm = document.createElement("form");
      tempForm.method = "POST";
      tempForm.action = actionUrl;
      const tokenInput = document.createElement("input");
      tokenInput.type = "hidden";
      tokenInput.name = "_csrf";
      tokenInput.value = csrfToken();
      tempForm.appendChild(tokenInput);
      document.body.appendChild(tempForm);
      tempForm.submit();
      return;
    }

    const copyButton = e.target.closest(".link-slug-copy");
    if (copyButton) {
      e.preventDefault();

      const slug = copyButton.closest("tr[data-slug]")?.dataset.slug;
      if (!slug) return;

      copyShortLink(slug, copyButton.querySelector("i"));
    }
  });

  const hostNameElements = document.querySelectorAll(".host-name");
  hostNameElements.forEach((el) => {
    el.textContent = window.location.host;
  });
}

function csrfToken() {
  return document.querySelector('meta[name="csrf-token"]')?.content ?? "";
}

function copyShortLink(slug, icon) {
  if (!navigator.clipboard) return Promise.resolve(false);

  const textToCopy = `${window.location.origin}/${slug}`;
  return navigator.clipboard
    .writeText(textToCopy)
    .then(() => {
      if (!icon) return true;
      const originalIcon = icon.className;
      icon.className = "fa-solid fa-check text-green-500";
      setTimeout(() => {
        icon.className = originalIcon;
      }, 1500);
      return true;
    })
    .catch((error) => {
      console.warn("Could not copy the link:", error);
      return false;
    });
}

function evenSplit(count) {
  const value = Math.floor(100 / count);
  const remainder = 100 % count;
  return Array.from({ length: count }, (_, i) =>
    i < remainder ? value + 1 : value,
  );
}

function isEvenSplit(percentages) {
  if (percentages.length === 0) return true;
  const close = (a, b) => Math.abs(a - b) < 0.01;
  const expected = evenSplit(percentages.length);
  return (
    percentages.every((val) => close(val, percentages[0])) ||
    percentages.every((val, i) => close(val, expected[i]))
  );
}

function initializeDynamicForm(formSelector) {
  const form = document.querySelector(formSelector);
  if (!form) return;

  const urlsContainer = form.querySelector(".urls-container");
  const addBtn = form.querySelector(".add-url-btn");
  const errorEl = form.querySelector(".error-message");
  const errorIcon = form.querySelector(".error-icon");
  const autoCalcToggle = form.querySelector(".auto-calc-toggle");
  const autoManualLabel = form.querySelector(".auto-manual-label");

  const showError = (message) => {
    if (errorEl) errorEl.textContent = message;
    if (errorIcon) errorIcon.classList.remove("hidden");
  };

  const hideError = () => {
    if (errorEl) errorEl.textContent = "";
    if (errorIcon) errorIcon.classList.add("hidden");
  };

  const autoCalculatePercentages = () => {
    if (!autoCalcToggle || autoCalcToggle.checked) return;

    const percentInputs = form.querySelectorAll("input[name='perc']");
    if (percentInputs.length === 0) return;

    const split = evenSplit(percentInputs.length);
    percentInputs.forEach((input, i) => {
      input.value = split[i];
    });
  };

  const addField = () => {
    if (form.querySelectorAll(".url-pair").length >= 100) {
      showError("Cannot have more than 100 URL fields.");
      return;
    }
    hideError();

    const newFieldHtml = `
      <div class="url-pair space-y-4 border-t border-gray-200 pt-6 sm:space-y-0 sm:grid sm:grid-cols-12 sm:gap-x-4 sm:items-center sm:pt-5">
        <div class="sm:col-span-7">
          <label class="sr-only">URL</label>
          <input type="url" name="url" value="https://" class="block w-full appearance-none rounded-md border border-gray-300 px-3 py-2 placeholder-gray-400 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-indigo-500 sm:text-sm" required />
        </div>
        <div class="sm:col-span-3">
          <label class="sr-only">Percentage</label>
          <div class="relative">
            <input type="number" name="perc" value="0" min="0" max="100" class="block w-full appearance-none rounded-md border border-gray-300 px-3 py-2 placeholder-gray-400 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-indigo-500 sm:text-sm" required />
            <div class="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3"><span class="text-gray-500 sm:text-sm">%</span></div>
          </div>
        </div>
        <div class="sm:col-span-2 flex items-center space-x-3">
          <button type="button" class="delete-btn rounded-md p-2 text-gray-400 hover:bg-red-100 hover:text-red-700">
            <span class="sr-only">Delete</span>
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </div>
      </div>`;

    urlsContainer.insertAdjacentHTML("beforeend", newFieldHtml);
    autoCalculatePercentages();
  };

  const removeField = (button) => {
    if (form.querySelectorAll(".url-pair").length > 1) {
      button.closest(".url-pair").remove();
      autoCalculatePercentages();
    } else {
      showError("Must have at least one URL field.");
    }
  };

  const validateForm = (event) => {
    const urlInputs = Array.from(form.querySelectorAll("input[name='url']"));
    const urlValues = urlInputs.map((input) => input.value.trim());

    if (new Set(urlValues).size !== urlValues.length) {
      showError("Destination URLs must be unique.");
      event.preventDefault();
      return;
    }

    const percentInputs = Array.from(
      form.querySelectorAll("input[name='perc']"),
    );
    const totalPercent = percentInputs.reduce(
      (sum, input) => sum + (parseFloat(input.value) || 0),
      0,
    );
    if (Math.round(totalPercent) !== 100) {
      showError("Total percentage must equal 100.");
      event.preventDefault();
      return;
    }

    hideError();
  };

  form.addEventListener("submit", validateForm);
  if (addBtn) addBtn.addEventListener("click", addField);

  form.addEventListener("click", (e) => {
    const deleteBtn = e.target.closest(".delete-btn");
    if (deleteBtn) removeField(deleteBtn);
  });

  if (autoCalcToggle) {
    autoCalcToggle.addEventListener("change", () => {
      if (autoManualLabel) {
        autoManualLabel.textContent = autoCalcToggle.checked
          ? "Manual"
          : "Auto";
      }

      if (!autoCalcToggle.checked) {
        autoCalculatePercentages();
      }
    });
  }

  if (
    form.classList.contains("createForm") &&
    form.querySelectorAll(".url-pair").length === 0
  ) {
    addField();
  } else if (form.classList.contains("editForm")) {
    const percentInputs = form.querySelectorAll("input[name='perc']");
    const percentages = Array.from(percentInputs).map((input) =>
      parseFloat(input.value),
    );
    if (!isEvenSplit(percentages) && autoCalcToggle) {
      autoCalcToggle.checked = true;
      if (autoManualLabel) autoManualLabel.textContent = "Manual";
    }
  }
}

function initializeModal() {
  $(".modal").on("show.bs.modal", function (event) {
    const button = $(event.relatedTarget);
    const shortId = button.data("id");
    const modal = $(this);

    if (!shortId) return;

    const deleteForm = modal.find(".delete-form");
    const archiveForm = modal.find(".archive-form");

    if (deleteForm.length) {
      const action = deleteForm.hasClass("archive-delete")
        ? `/archive/delete/${shortId}?_method=DELETE`
        : `/delete/${shortId}?_method=DELETE`;
      deleteForm.attr("action", action);
    }

    if (archiveForm.length) {
      archiveForm.attr("action", `/archive/${shortId}?_method=PUT`);
    }
  });

  $(".modal").on("hidden.bs.modal", function () {
    const modal = $(this);
    modal.find(".delete-form").attr("action", "");
    modal.find(".archive-form").attr("action", "");
  });
}
