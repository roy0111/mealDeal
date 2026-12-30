/**
 * MealDeal Static Frontend — Core Application Logic
 * Handles BMI/BMR/TDEE calculations, allergy-safe meal planning, cost estimation,
 * body exercise suggestions & live timer, date-based tracking, SVG charts, and JSON backup/restore.
 */

(() => {
  const { CURRENCIES, ALLERGENS, DIET_TYPES, MEALS, EXERCISES, NUTRITION_GUIDE, HEALTH_INSIGHTS } = window.MEALDEAL_DATA;
  const STORAGE_KEY = 'mealdeal_health_app_v1';
  const THEME_KEY = 'mealdeal_theme_v1';
  const SLOTS = [
    { key: 'breakfast', label: 'Breakfast' },
    { key: 'snack1', label: 'Morning Snack' },
    { key: 'lunch', label: 'Lunch' },
    { key: 'snack2', label: 'Afternoon Snack' },
    { key: 'dinner', label: 'Dinner' }
  ];

  const todayISO = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const shiftDateISO = (iso, deltaDays) => {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d + deltaDays);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  };

  const formatDateNice = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const DEFAULT_PROFILE = {
    name: '',
    unitSystem: 'metric',
    gender: 'male',
    age: 28,
    weightKg: 70,
    heightCm: 175,
    activity: 'moderate',
    goal: 'maintain',
    diet: 'balanced',
    budget: 'moderate',
    currency: 'USD',
    planDuration: 'monthly',
    allergies: [],
    customAllergies: ''
  };

  const DEAL_HORIZONS = {
    '2weeks': {
      key: '2weeks',
      shortLabel: '2 Weeks',
      title: '2-Week Smart Meal Deal (14 Days)',
      days: 14,
      discount: 0.08,
      tagline: 'Fast 14-day metabolic reset with rotating allergy-safe meals and 8% batch-prep savings.',
      subcycles: [
        { key: 'w1', label: 'Week 1 (Days 1–7)', startDay: 0, count: 7 },
        { key: 'w2', label: 'Week 2 (Days 8–14)', startDay: 7, count: 7 }
      ]
    },
    monthly: {
      key: 'monthly',
      shortLabel: 'Monthly',
      title: 'Monthly Meal Deal Plan (30 Days)',
      days: 30,
      discount: 0.14,
      tagline: 'Full 30-day structured meal rotation across 4 themed weeks with 14% monthly grocery savings.',
      subcycles: [
        { key: 'w1', label: 'Week 1 · Kickstart', startDay: 0, count: 7 },
        { key: 'w2', label: 'Week 2 · Variety', startDay: 7, count: 7 },
        { key: 'w3', label: 'Week 3 · Value Prep', startDay: 14, count: 7 },
        { key: 'w4', label: 'Week 4 · Peak Balance', startDay: 21, count: 9 }
      ]
    },
    yearly: {
      key: 'yearly',
      shortLabel: 'Yearly',
      title: 'Yearly 4-Season Meal Deal (365 Days)',
      days: 365,
      discount: 0.22,
      tagline: 'Year-round sustainable nutrition across 4 seasonal rotations with 22% bulk & seasonal buying savings.',
      subcycles: [
        { key: 'spring', label: '🌸 Spring (Mar–May)', startDay: 0, count: 6, months: '92 days · Light greens & fresh legumes' },
        { key: 'summer', label: '☀️ Summer (Jun–Aug)', startDay: 6, count: 6, months: '92 days · High-hydration bowls & crisp produce' },
        { key: 'autumn', label: '🍂 Autumn (Sep–Nov)', startDay: 12, count: 6, months: '91 days · Warm grains, roots & lean protein' },
        { key: 'winter', label: '❄️ Winter (Dec–Feb)', startDay: 18, count: 6, months: '90 days · Hearty stews, immunity & recovery' }
      ]
    }
  };

  const DEFAULT_VITALS = {
    bpSys: 118,
    bpDia: 76,
    rhr: 68,
    spo2: 98,
    glucose: 92,
    hba1c: 5.3,
    hemoglobin: 14.5,
    waistCm: 81,
    cholTotal: 178,
    ldl: 95,
    hdl: 58,
    trig: 110,
    sleepHrs: 7.5
  };

  // Application State
  const state = {
    activeDate: todayISO(),
    activeTab: 'profile',
    activeMealSlide: 0,
    exerciseFocus: 'recommended',
    dealSubcycleIdx: 0,
    nutritionCategory: 'all',
    nutritionSearch: '',
    nutritionSort: 'default',
    nutritionSafeOnly: false,
    profile: { ...DEFAULT_PROFILE },
    vitals: { ...DEFAULT_VITALS },
    // Current working day state
    currentDay: {
      notes: '',
      meals: {},       // slot -> mealId
      eaten: {},       // slot -> boolean
      exerciseSets: {} // exerciseId -> number of sets completed
    },
    // Persistent map: 'YYYY-MM-DD' -> saved day snapshot
    logsByDate: {},
    // Pending JSON import payload
    pendingImport: null,
    // Active exercise visual demo modal
    demoExerciseId: null,
    // Timer state
    timer: {
      label: 'Select an exercise or preset below',
      totalSec: 45,
      remainingSec: 45,
      running: false,
      intervalId: null
    }
  };

  // DOM Cache
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  // =========================================================================
  // Persistence (LocalStorage) & Initialization
  // =========================================================================
  function loadFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.profile) {
          state.profile = { ...DEFAULT_PROFILE, ...parsed.profile };
        }
        if (parsed.vitals) {
          state.vitals = { ...DEFAULT_VITALS, ...parsed.vitals };
        }
        if (parsed.logsByDate && typeof parsed.logsByDate === 'object') {
          state.logsByDate = parsed.logsByDate;
        }
      }
    } catch (e) {
      console.warn('Could not load saved state:', e);
    }

    const savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      $('#btn-theme-toggle').textContent = '☀️';
    }
  }

  function saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        schema: 'mealdeal.health.v1',
        profile: state.profile,
        vitals: state.vitals,
        logsByDate: state.logsByDate
      }));
    } catch (e) {
      console.warn('Could not persist state:', e);
    }
  }

  // =========================================================================
  // Health & Metabolic Calculations
  // =========================================================================
  function computeMetrics(profile = state.profile) {
    const weight = Math.max(25, Number(profile.weightKg) || 70);
    const heightCm = Math.max(100, Number(profile.heightCm) || 175);
    const heightM = heightCm / 100;
    const age = Math.max(12, Math.min(110, Number(profile.age) || 28));

    const bmi = weight / (heightM * heightM);
    let bmiCategory = 'normal';
    let bmiLabel = 'Healthy';
    let bmiBadgeClass = 'badge-healthy';

    if (bmi < 18.5) {
      bmiCategory = 'underweight';
      bmiLabel = 'Underweight';
      bmiBadgeClass = 'badge-info';
    } else if (bmi < 25) {
      bmiCategory = 'normal';
      bmiLabel = 'Healthy';
      bmiBadgeClass = 'badge-healthy';
    } else if (bmi < 30) {
      bmiCategory = 'overweight';
      bmiLabel = 'Overweight';
      bmiBadgeClass = 'badge-warn';
    } else {
      bmiCategory = 'obese';
      bmiLabel = 'Obese';
      bmiBadgeClass = 'badge-danger';
    }

    // Mifflin-St Jeor Equation
    const baseBmr = 10 * weight + 6.25 * heightCm - 5 * age;
    let bmr = baseBmr - 78; // neutral average
    if (profile.gender === 'male') bmr = baseBmr + 5;
    else if (profile.gender === 'female') bmr = baseBmr - 161;

    const activityMultipliers = {
      sedentary: 1.2,
      light: 1.375,
      moderate: 1.55,
      very: 1.725,
      athlete: 1.9
    };
    const tdee = bmr * (activityMultipliers[profile.activity] || 1.55);

    // Goal adjustment
    let targetCalories = tdee;
    if (profile.goal === 'lose') targetCalories = Math.max(1250, tdee - 450);
    else if (profile.goal === 'build') targetCalories = tdee + 300;
    else if (profile.goal === 'wellness') targetCalories = tdee - 80;
    targetCalories = Math.round(targetCalories / 10) * 10;

    // Diet-aware macro split
    let macroSplit = { p: 0.25, c: 0.45, f: 0.30 };
    if (profile.diet === 'keto') macroSplit = { p: 0.25, c: 0.10, f: 0.65 };
    else if (profile.diet === 'high_protein' || profile.goal === 'build') macroSplit = { p: 0.34, c: 0.40, f: 0.26 };
    else if (profile.diet === 'vegan' || profile.diet === 'vegetarian') macroSplit = { p: 0.22, c: 0.50, f: 0.28 };
    else if (profile.diet === 'mediterranean') macroSplit = { p: 0.24, c: 0.43, f: 0.33 };

    const proteinG = Math.round((targetCalories * macroSplit.p) / 4);
    const carbsG = Math.round((targetCalories * macroSplit.c) / 4);
    const fatG = Math.round((targetCalories * macroSplit.f) / 9);

    // Healthy weight range (BMI 18.5 to 24.9)
    const minIdealKg = Math.round(18.5 * heightM * heightM);
    const maxIdealKg = Math.round(24.9 * heightM * heightM);

    // Hydration: ~35 ml per kg + extra for activity
    const actWaterBonus = { sedentary: 0, light: 0.25, moderate: 0.45, very: 0.7, athlete: 1.0 }[profile.activity] || 0.4;
    const waterL = Math.round(((weight * 0.033) + actWaterBonus) * 10) / 10;

    return {
      bmi: Math.round(bmi * 10) / 10,
      bmiCategory,
      bmiLabel,
      bmiBadgeClass,
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      targetCalories,
      macroSplit,
      proteinG,
      carbsG,
      fatG,
      minIdealKg,
      maxIdealKg,
      waterL
    };
  }

  // =========================================================================
  // Currency & Formatting Helpers
  // =========================================================================
  function formatMoney(usdAmount, currencyCode = state.profile.currency) {
    const curr = CURRENCIES[currencyCode] || CURRENCIES.USD;
    const converted = usdAmount * curr.rate;
    const decimals = curr.rate >= 40 ? 0 : 2;
    return `${curr.symbol}${converted.toFixed(decimals)}`;
  }

  function formatWeightDisplay(kg) {
    if (state.profile.unitSystem === 'imperial') {
      return `${Math.round(kg * 2.20462 * 10) / 10} lb`;
    }
    return `${Math.round(kg * 10) / 10} kg`;
  }

  function formatIdealRange(minKg, maxKg) {
    if (state.profile.unitSystem === 'imperial') {
      return `${Math.round(minKg * 2.20462)}–${Math.round(maxKg * 2.20462)} lb`;
    }
    return `${minKg}–${maxKg} kg`;
  }

  // =========================================================================
  // Allergy-Safe & Diet-Matched Meal Selection Engine
  // =========================================================================
  function getCustomAllergyTokens(profile = state.profile) {
    return (profile.customAllergies || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  }

  function isMealSafe(meal, profile = state.profile) {
    const blocked = new Set(profile.allergies || []);
    for (const alg of meal.allergens) {
      if (blocked.has(alg)) return false;
    }
    const customTokens = getCustomAllergyTokens(profile);
    if (customTokens.length > 0) {
      const hay = `${meal.name} ${meal.ingredients.join(' ')}`.toLowerCase();
      for (const tok of customTokens) {
        if (hay.includes(tok)) return false;
      }
    }
    return true;
  }

  function getEligibleMealsForSlot(slotKey, profile = state.profile) {
    // 1. Strict diet + strict allergies
    let matches = MEALS.filter((m) => m.slot === slotKey && m.diets.includes(profile.diet) && isMealSafe(m, profile));
    // 2. Fallback: allergy-safe across all diets if combo is very restrictive
    if (matches.length === 0) {
      matches = MEALS.filter((m) => m.slot === slotKey && isMealSafe(m, profile));
    }
    // 3. Absolute fallback if custom word excluded everything
    if (matches.length === 0) {
      matches = MEALS.filter((m) => m.slot === slotKey && m.allergens.length === 0);
    }

    // Sort by budget proximity
    const budgetRank = { economy: 0, moderate: 1, premium: 2 };
    const targetRank = budgetRank[profile.budget] ?? 1;
    return matches.sort((a, b) => {
      const da = Math.abs((budgetRank[a.budget] ?? 1) - targetRank);
      const db = Math.abs((budgetRank[b.budget] ?? 1) - targetRank);
      if (da !== db) return da - db;
      return a.costUSD - b.costUSD;
    });
  }

  function generateMealPlan(forceShuffle = false) {
    const nextMeals = {};
    for (const slot of SLOTS) {
      const pool = getEligibleMealsForSlot(slot.key);
      const existingId = state.currentDay.meals[slot.key];
      const existingStillValid = pool.some((m) => m.id === existingId);

      if (!forceShuffle && existingStillValid) {
        nextMeals[slot.key] = existingId;
      } else if (forceShuffle && pool.length > 1) {
        const alternatives = pool.filter((m) => m.id !== existingId);
        const pick = alternatives[Math.floor(Math.random() * alternatives.length)];
        nextMeals[slot.key] = pick.id;
      } else {
        // Deterministic date-seeded pick so different days get variety
        const seed = state.activeDate.split('-').reduce((acc, v) => acc + Number(v), 0) + slot.key.length;
        nextMeals[slot.key] = pool[seed % pool.length].id;
      }
    }
    state.currentDay.meals = nextMeals;
  }

  function swapSingleMeal(slotKey) {
    const pool = getEligibleMealsForSlot(slotKey);
    if (pool.length <= 1) {
      showToast('No other allergy-safe alternatives available for this meal slot.');
      return;
    }
    const currId = state.currentDay.meals[slotKey];
    const idx = pool.findIndex((m) => m.id === currId);
    const nextMeal = pool[(idx + 1) % pool.length];
    state.currentDay.meals[slotKey] = nextMeal.id;
    state.currentDay.eaten[slotKey] = false;
    renderAll();
    showToast(`Swapped to "${nextMeal.name}"`);
  }

  function getActiveMealsList() {
    return SLOTS.map((slot) => {
      const mealId = state.currentDay.meals[slot.key];
      const meal = MEALS.find((m) => m.id === mealId) || getEligibleMealsForSlot(slot.key)[0];
      return { slot, meal };
    });
  }

  // =========================================================================
  // Exercise Suggestions Engine
  // =========================================================================
  function getSuggestedExercises() {
    const focus = state.exerciseFocus;
    const goal = state.profile.goal;

    if (focus !== 'recommended') {
      return EXERCISES.filter((ex) => ex.category === focus);
    }

    // Build a smart balanced daily routine (6 exercises) based on user's health goal
    const goalMatched = EXERCISES.filter((ex) => ex.goals.includes(goal));
    const cardio = goalMatched.filter((e) => e.category === 'cardio').slice(0, goal === 'lose' ? 2 : 1);
    const strength = goalMatched.filter((e) => e.category === 'strength').slice(0, goal === 'build' ? 4 : 3);
    const mobility = goalMatched.filter((e) => e.category === 'mobility').slice(0, goal === 'wellness' ? 2 : 1);

    return [...cardio, ...strength, ...mobility];
  }

  function computeWorkoutProgress(exercises = getSuggestedExercises()) {
    let totalSets = 0;
    let doneSets = 0;
    let totalMin = 0;
    let doneMin = 0;
    let burnedKcal = 0;

    for (const ex of exercises) {
      totalSets += ex.sets;
      totalMin += ex.durationMin;
      const done = Math.min(ex.sets, Number(state.currentDay.exerciseSets[ex.id]) || 0);
      doneSets += done;
      const ratio = ex.sets > 0 ? done / ex.sets : 0;
      doneMin += Math.round(ex.durationMin * ratio);
      burnedKcal += Math.round(ex.kcalPerSession * ratio);
    }

    return { totalSets, doneSets, totalMin, doneMin, burnedKcal };
  }

  // =========================================================================
  // Date-Based Trace Management
  // =========================================================================
  function loadDateIntoWorkspace(dateISO) {
    state.activeDate = dateISO;
    $('#active-date').value = dateISO;
    $('#workout-date-tag').textContent = formatDateNice(dateISO);

    const saved = state.logsByDate[dateISO];
    if (saved) {
      // Load that date's weight, diet, allergies, meals, exercises & notes
      if (saved.profileSnapshot) {
        state.profile = {
          ...state.profile,
          ...saved.profileSnapshot
        };
        syncProfileInputsFromState();
      }
      if (saved.vitals) {
        state.vitals = { ...DEFAULT_VITALS, ...saved.vitals };
        syncVitalsInputsFromState();
      }
      state.currentDay = {
        notes: saved.notes || '',
        meals: { ...(saved.meals || {}) },
        eaten: { ...(saved.eaten || {}) },
        exerciseSets: { ...(saved.exerciseSets || {}) }
      };
      // Ensure every meal slot has a valid meal
      generateMealPlan(false);
    } else {
      state.currentDay = {
        notes: '',
        meals: {},
        eaten: {},
        exerciseSets: {}
      };
      generateMealPlan(false);
    }

    $('#input-notes').value = state.currentDay.notes || '';
    renderAll();
  }

  function saveCurrentDateLog(silent = false) {
    const metrics = computeMetrics();
    const activeMeals = getActiveMealsList();
    const dailyCostUSD = activeMeals.reduce((sum, item) => sum + item.meal.costUSD, 0);
    const caloriesEaten = activeMeals.reduce((sum, item) => sum + (state.currentDay.eaten[item.slot.key] ? item.meal.calories : 0), 0);
    const workout = computeWorkoutProgress();

    state.currentDay.notes = $('#input-notes').value.trim();

    state.logsByDate[state.activeDate] = {
      date: state.activeDate,
      savedAt: new Date().toISOString(),
      profileSnapshot: {
        gender: state.profile.gender,
        age: state.profile.age,
        weightKg: state.profile.weightKg,
        heightCm: state.profile.heightCm,
        activity: state.profile.activity,
        goal: state.profile.goal,
        diet: state.profile.diet,
        budget: state.profile.budget,
        currency: state.profile.currency,
        planDuration: state.profile.planDuration,
        allergies: [...state.profile.allergies],
        customAllergies: state.profile.customAllergies
      },
      metrics: {
        bmi: metrics.bmi,
        bmiLabel: metrics.bmiLabel,
        targetCalories: metrics.targetCalories,
        caloriesEaten,
        dailyCostUSD: Math.round(dailyCostUSD * 100) / 100,
        workoutMinutes: workout.doneMin,
        workoutSetsDone: workout.doneSets,
        workoutKcalBurned: workout.burnedKcal
      },
      notes: state.currentDay.notes,
      vitals: { ...state.vitals },
      meals: { ...state.currentDay.meals },
      eaten: { ...state.currentDay.eaten },
      exerciseSets: { ...state.currentDay.exerciseSets }
    };

    saveToStorage();
    renderAll();
    if (!silent) {
      showToast(`Saved health log for ${formatDateNice(state.activeDate)}`);
    }
  }

  // =========================================================================
  // JSON Export & Import (Download / Load & Trace by Date)
  // =========================================================================
  function exportJSON() {
    // Automatically capture current day edits if user has already saved this date
    if (state.logsByDate[state.activeDate]) {
      saveCurrentDateLog(true);
    }

    const dealSummary = computeMealDealPackage(state.profile.planDuration || 'monthly', computeMetrics());
    const payload = {
      schema: 'mealdeal.health.v1',
      appName: 'MealDeal Health, Diet & Exercise Planner',
      exportedAt: new Date().toISOString(),
      profile: state.profile,
      vitals: state.vitals,
      mealDealSummary: {
        horizon: dealSummary.cfg.key,
        title: dealSummary.cfg.title,
        days: dealSummary.cfg.days,
        currency: state.profile.currency,
        regularTotalUSD: dealSummary.regularTotalUSD,
        dealTotalUSD: dealSummary.dealTotalUSD,
        savingsUSD: dealSummary.savingsUSD,
        effectiveDailyUSD: dealSummary.effectiveDailyUSD,
        avgDailyCalories: dealSummary.avgDailyCalories,
        avgDailyProteinG: dealSummary.avgDailyProteinG
      },
      logsByDate: state.logsByDate
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mealdeal-health-data-${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Downloaded JSON health archive!');
  }

  function handleJSONFileSelected(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        if (!data || typeof data !== 'object' || (!data.profile && !data.logsByDate)) {
          showToast('Invalid JSON format. Please select a MealDeal export file.');
          return;
        }
        const logs = data.logsByDate && typeof data.logsByDate === 'object' ? data.logsByDate : {};
        const dates = Object.keys(logs).sort();
        state.pendingImport = { profile: data.profile || null, vitals: data.vitals || null, logsByDate: logs };

        const dateRange = dates.length
          ? `${formatDateNice(dates[0])} → ${formatDateNice(dates[dates.length - 1])}`
          : 'No dated entries';

        $('#import-modal-body').innerHTML = `
          <p>File <strong>${escapeHTML(file.name)}</strong> is valid and ready to load.</p>
          <ul class="import-summary-list">
            <li><strong>Profile Name:</strong> ${escapeHTML(data.profile?.name || 'Unnamed User')}</li>
            <li><strong>Diet Preference:</strong> ${escapeHTML(data.profile?.diet || 'N/A')}</li>
            <li><strong>Meal Deal Plan:</strong> ${escapeHTML(DEAL_HORIZONS[data.profile?.planDuration]?.title || data.mealDealSummary?.title || 'Monthly Meal Deal')}</li>
            <li><strong>Allergies Listed:</strong> ${data.profile?.allergies?.length ? escapeHTML(data.profile.allergies.join(', ')) : 'None'}</li>
            <li><strong>Dated Health Logs Found:</strong> ${dates.length} day(s)</li>
            <li><strong>Date Range:</strong> ${dateRange}</li>
          </ul>
          <p style="margin-top:12px;">Choose <strong>Merge by Date</strong> to combine with existing browser logs, or <strong>Replace All Data</strong> to restore this archive cleanly.</p>
        `;
        $('#import-modal').classList.remove('hidden');
      } catch (err) {
        showToast('Could not parse JSON file. Ensure it is valid JSON.');
      }
    };
    reader.readAsText(file);
  }

  function applyPendingImport(mode) {
    if (!state.pendingImport) return;
    const { profile, vitals, logsByDate } = state.pendingImport;

    if (mode === 'replace') {
      state.profile = { ...DEFAULT_PROFILE, ...(profile || {}) };
      state.vitals = { ...DEFAULT_VITALS, ...(vitals || {}) };
      state.logsByDate = { ...logsByDate };
    } else {
      if (profile) {
        state.profile = { ...state.profile, ...profile };
      }
      if (vitals) {
        state.vitals = { ...state.vitals, ...vitals };
      }
      state.logsByDate = { ...state.logsByDate, ...logsByDate };
    }

    state.pendingImport = null;
    $('#import-modal').classList.add('hidden');
    saveToStorage();
    syncProfileInputsFromState();
    syncVitalsInputsFromState();

    // Jump to latest imported date if available
    const allDates = Object.keys(state.logsByDate).sort();
    if (allDates.length > 0) {
      loadDateIntoWorkspace(allDates[allDates.length - 1]);
    } else {
      generateMealPlan(false);
      renderAll();
    }

    showToast(mode === 'replace' ? 'Restored health data from JSON!' : 'Merged JSON logs by date!');
  }

  function loadSampleSevenDayData() {
    const baseWeight = Number(state.profile.weightKg) || 72;
    const today = todayISO();
    const sampleNotes = [
      'Started meal plan, felt energized after lunch.',
      'Hydration on point, completed squats & plank.',
      'Slight afternoon fatigue, swapped snack for extra protein.',
      'Great morning walk, digestion felt very light.',
      'Hit all 5 allergy-safe meals within budget!',
      'Restorative mobility session, slept 8 hours.',
      'Steady energy and noticeable stamina boost.'
    ];

    for (let i = 6; i >= 0; i--) {
      const dt = shiftDateISO(today, -i);
      const weightDay = Math.round((baseWeight + (i * 0.25) - 0.5) * 10) / 10;
      const snapProfile = { ...state.profile, weightKg: weightDay };
      const m = computeMetrics(snapProfile);

      // Pick deterministic safe meals for this sample day
      const mealsMap = {};
      const eatenMap = {};
      let costUSD = 0;
      let eatenKcal = 0;

      SLOTS.forEach((slot, sIdx) => {
        const pool = getEligibleMealsForSlot(slot.key, snapProfile);
        const pick = pool[(i + sIdx) % pool.length];
        mealsMap[slot.key] = pick.id;
        const wasEaten = !(i === 2 && sIdx === 3); // slight realistic variation
        eatenMap[slot.key] = wasEaten;
        costUSD += pick.costUSD;
        if (wasEaten) eatenKcal += pick.calories;
      });

      const exList = getSuggestedExercises();
      const exSets = {};
      let setsDone = 0;
      let minsDone = 0;
      let kcalBurn = 0;
      exList.forEach((ex, eIdx) => {
        const done = (i + eIdx) % 4 === 0 ? Math.max(1, ex.sets - 1) : ex.sets;
        exSets[ex.id] = done;
        setsDone += done;
        const r = done / ex.sets;
        minsDone += Math.round(ex.durationMin * r);
        kcalBurn += Math.round(ex.kcalPerSession * r);
      });

      state.logsByDate[dt] = {
        date: dt,
        savedAt: new Date().toISOString(),
        profileSnapshot: {
          gender: snapProfile.gender,
          age: snapProfile.age,
          weightKg: weightDay,
          heightCm: snapProfile.heightCm,
          activity: snapProfile.activity,
          goal: snapProfile.goal,
          diet: snapProfile.diet,
          budget: snapProfile.budget,
          currency: snapProfile.currency,
          allergies: [...snapProfile.allergies],
          customAllergies: snapProfile.customAllergies
        },
        metrics: {
          bmi: m.bmi,
          bmiLabel: m.bmiLabel,
          targetCalories: m.targetCalories,
          caloriesEaten: eatenKcal,
          dailyCostUSD: Math.round(costUSD * 100) / 100,
          workoutMinutes: minsDone,
          workoutSetsDone: setsDone,
          workoutKcalBurned: kcalBurn
        },
        notes: sampleNotes[6 - i],
        meals: mealsMap,
        eaten: eatenMap,
        exerciseSets: exSets
      };
    }

    saveToStorage();
    loadDateIntoWorkspace(today);
    showToast('Loaded 7 days of sample health trace data!');
  }

  // =========================================================================
  // Live Exercise & Rest Countdown Timer
  // =========================================================================
  function playChime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.25);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    } catch (_) {
      // Audio context optional
    }
  }

  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function renderTimer() {
    $('#timer-exercise-name').textContent = state.timer.label;
    $('#timer-clock').textContent = formatMMSS(state.timer.remainingSec);
    const pct = state.timer.totalSec > 0 ? (state.timer.remainingSec / state.timer.totalSec) * 100 : 0;
    $('#timer-progress-bar').style.width = `${pct}%`;

    const badge = $('#timer-mode-badge');
    if (state.timer.running) {
      badge.textContent = 'Running';
      badge.className = 'badge badge-healthy';
    } else if (state.timer.remainingSec === 0) {
      badge.textContent = 'Complete!';
      badge.className = 'badge badge-warn';
    } else {
      badge.textContent = 'Ready';
      badge.className = 'badge badge-accent';
    }
  }

  function setTimerDuration(seconds, label) {
    stopTimer();
    state.timer.totalSec = seconds;
    state.timer.remainingSec = seconds;
    if (label) state.timer.label = label;
    renderTimer();
  }

  function startTimer() {
    if (state.timer.running) return;
    if (state.timer.remainingSec <= 0) {
      state.timer.remainingSec = state.timer.totalSec;
    }
    state.timer.running = true;
    renderTimer();
    state.timer.intervalId = setInterval(() => {
      state.timer.remainingSec -= 1;
      if (state.timer.remainingSec <= 0) {
        state.timer.remainingSec = 0;
        stopTimer();
        playChime();
        showToast(`⏱ Timer finished: ${state.timer.label}`);
      }
      renderTimer();
    }, 1000);
  }

  function stopTimer() {
    state.timer.running = false;
    if (state.timer.intervalId) {
      clearInterval(state.timer.intervalId);
      state.timer.intervalId = null;
    }
    renderTimer();
  }

  // =========================================================================
  // Rendering Functions
  // =========================================================================
  function renderAll() {
    const metrics = computeMetrics();
    const activeMeals = getActiveMealsList();
    const exercises = getSuggestedExercises();

    renderTopSummary(metrics, activeMeals, exercises);
    renderProfileMetrics(metrics);
    renderCheckupPanel(metrics);
    renderMealsPanel(metrics, activeMeals);
    renderMealDealsPanel(metrics);
    renderNutritionGuidePanel();
    renderExercisesPanel(exercises);
    renderHistoryPanel();
    renderTimer();

    const hasSavedLog = Boolean(state.logsByDate[state.activeDate]);
    $('#date-log-dot').classList.toggle('has-log', hasSavedLog);
    $('#date-log-dot').title = hasSavedLog ? 'Saved log exists for this date' : 'Unsaved date (click Save Day)';
    $('#history-count-badge').textContent = Object.keys(state.logsByDate).length;
  }

  function renderTopSummary(metrics, activeMeals, exercises) {
    $('#kpi-bmi').textContent = metrics.bmi.toFixed(1);
    const kpiBadge = $('#kpi-bmi-badge');
    kpiBadge.textContent = metrics.bmiLabel;
    kpiBadge.className = `badge ${metrics.bmiBadgeClass}`;
    $('#kpi-ideal-weight').textContent = `Healthy range: ${formatIdealRange(metrics.minIdealKg, metrics.maxIdealKg)}`;

    const eatenKcal = activeMeals.reduce((s, x) => s + (state.currentDay.eaten[x.slot.key] ? x.meal.calories : 0), 0);
    $('#kpi-calories').textContent = metrics.targetCalories.toLocaleString();
    $('#kpi-calories-progress').textContent = `${eatenKcal.toLocaleString()} / ${metrics.targetCalories.toLocaleString()} kcal eaten`;

    const dailyCostUSD = activeMeals.reduce((s, x) => s + x.meal.costUSD, 0);
    const activeDeal = computeMealDealPackage(state.profile.planDuration || 'monthly', metrics);
    $('#kpi-cost').textContent = formatMoney(dailyCostUSD);
    $('#kpi-cost-week').textContent = `${formatMoney(activeDeal.dealTotalUSD)} / ${activeDeal.cfg.shortLabel.toLowerCase()}`;
    $('#kpi-cost-tier').textContent = `${capitalize(state.profile.budget)} · Save ${Math.round(activeDeal.cfg.discount * 100)}% on ${activeDeal.cfg.shortLabel} deal`;

    const wp = computeWorkoutProgress(exercises);
    $('#kpi-workout').textContent = `${wp.doneMin} / ${wp.totalMin}`;
    $('#kpi-hydration').textContent = `💧 Water goal: ${metrics.waterL.toFixed(1)} L / day`;
  }

  function renderProfileMetrics(metrics) {
    // BMI Gauge needle rotation: map BMI 14..38 -> -85deg..+85deg
    const clamped = Math.max(14, Math.min(38, metrics.bmi));
    const angle = ((clamped - 14) / (38 - 14)) * 170 - 85;
    $('#bmi-needle').setAttribute('transform', `rotate(${angle.toFixed(1)} 130 130)`);
    $('#bmi-svg-number').textContent = metrics.bmi.toFixed(1);

    const pill = $('#gauge-category-pill');
    pill.textContent = metrics.bmiLabel;
    pill.className = `badge ${metrics.bmiBadgeClass}`;

    const insight = HEALTH_INSIGHTS[metrics.bmiCategory];
    $('#insight-title').textContent = insight.title;
    $('#insight-text').textContent = insight.summary;

    $('#bmr-tdee-label').textContent = `BMR ${metrics.bmr.toLocaleString()} · TDEE ${metrics.tdee.toLocaleString()}`;
    $('#target-protein').textContent = `${metrics.proteinG}g (${Math.round(metrics.macroSplit.p * 100)}%)`;
    $('#target-carbs').textContent = `${metrics.carbsG}g (${Math.round(metrics.macroSplit.c * 100)}%)`;
    $('#target-fat').textContent = `${metrics.fatG}g (${Math.round(metrics.macroSplit.f * 100)}%)`;

    $('#bar-protein').style.width = `${Math.round(metrics.macroSplit.p * 100)}%`;
    $('#bar-carbs').style.width = `${Math.round(metrics.macroSplit.c * 100)}%`;
    $('#bar-fat').style.width = `${Math.round(metrics.macroSplit.f * 100)}%`;

    $('#stat-water').textContent = `${metrics.waterL.toFixed(1)} L`;
    $('#stat-ideal').textContent = formatIdealRange(metrics.minIdealKg, metrics.maxIdealKg);
  }

  // =========================================================================
  // Healthy BMI Chart (Weight × Height) & Blood/Vitals Condition Calculator
  // =========================================================================
  function syncVitalsInputsFromState() {
    const v = state.vitals;
    $('#v-bp-sys').value = v.bpSys;
    $('#v-bp-dia').value = v.bpDia;
    $('#v-rhr').value = v.rhr;
    $('#v-spo2').value = v.spo2;
    $('#v-glucose').value = v.glucose;
    $('#v-hba1c').value = v.hba1c;
    $('#v-hemoglobin').value = v.hemoglobin;
    $('#v-waist').value = v.waistCm;
    $('#v-chol-total').value = v.cholTotal;
    $('#v-ldl').value = v.ldl;
    $('#v-hdl').value = v.hdl;
    $('#v-trig').value = v.trig;
    $('#v-sleep').value = v.sleepHrs;
  }

  function readVitalsInputsIntoState() {
    const num = (sel, fallback) => {
      const val = Number($(sel).value);
      return Number.isFinite(val) && val > 0 ? val : fallback;
    };
    state.vitals = {
      bpSys: num('#v-bp-sys', 118),
      bpDia: num('#v-bp-dia', 76),
      rhr: num('#v-rhr', 68),
      spo2: num('#v-spo2', 98),
      glucose: num('#v-glucose', 92),
      hba1c: num('#v-hba1c', 5.3),
      hemoglobin: num('#v-hemoglobin', 14.5),
      waistCm: num('#v-waist', 81),
      cholTotal: num('#v-chol-total', 178),
      ldl: num('#v-ldl', 95),
      hdl: num('#v-hdl', 58),
      trig: num('#v-trig', 110),
      sleepHrs: num('#v-sleep', 7.5)
    };
    saveToStorage();
    renderCheckupPanel(computeMetrics());
  }

  function formatHeightShort(cm) {
    if (state.profile.unitSystem === 'imperial') {
      const totalIn = Math.round(cm / 2.54);
      return `${Math.floor(totalIn / 12)}'${totalIn % 12}"`;
    }
    return `${cm} cm`;
  }

  function renderHealthyBMIChart(metrics) {
    const isImp = state.profile.unitSystem === 'imperial';
    const userW = Math.max(25, Number(state.profile.weightKg) || 70);
    const userH = Math.max(100, Number(state.profile.heightCm) || 175);

    const W = 640, H = 350;
    const padL = 62, padR = 24, padT = 22, padB = 46;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const minW = 40, maxW = 130;
    const minH = 145, maxH = 200;

    const xOf = (kg) => padL + ((Math.max(minW, Math.min(maxW, kg)) - minW) / (maxW - minW)) * plotW;
    const yOf = (cm) => padT + (1 - (Math.max(minH, Math.min(maxH, cm)) - minH) / (maxH - minH)) * plotH;

    // Sample smooth boundary curves w = bmi * (h/100)^2 for BMI 18.5, 25, 30
    const heights = [];
    for (let cm = minH; cm <= maxH; cm += 2.5) heights.push(cm);

    const curvePts = (bmiVal) => heights.map((cm) => {
      const w = bmiVal * Math.pow(cm / 100, 2);
      return [xOf(w), yOf(cm)];
    });

    const c18 = curvePts(18.5);
    const c25 = curvePts(25.0);
    const c30 = curvePts(30.0);

    const polyBetween = (leftPts, rightPts) => {
      const fwd = leftPts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
      const rev = [...rightPts].reverse().map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
      return `${fwd} ${rev}`;
    };

    const leftEdge = heights.map((cm) => [xOf(minW), yOf(cm)]);
    const rightEdge = heights.map((cm) => [xOf(maxW), yOf(cm)]);

    const polyUnder = polyBetween(leftEdge, c18);
    const polyHealthy = polyBetween(c18, c25);
    const polyOver = polyBetween(c25, c30);
    const polyObese = polyBetween(c30, rightEdge);

    // Axis ticks
    const wTicks = [45, 60, 75, 90, 105, 120];
    const hTicks = [150, 160, 170, 180, 190, 200];

    const gridW = wTicks.map((kg) => {
      const x = xOf(kg);
      const lbl = isImp ? `${Math.round(kg * 2.20462)} lb` : `${kg} kg`;
      return `
        <line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${H - padB}" stroke="rgba(15,23,42,0.12)" stroke-dasharray="3 3"/>
        <text x="${x.toFixed(1)}" y="${H - padB + 17}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--text-muted)">${lbl}</text>
      `;
    }).join('');

    const gridH = hTicks.map((cm) => {
      const y = yOf(cm);
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(15,23,42,0.12)" stroke-dasharray="3 3"/>
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" font-weight="600" fill="var(--text-muted)">${formatHeightShort(cm)}</text>
      `;
    }).join('');

    const ux = xOf(userW);
    const uy = yOf(userH);
    const labelRight = ux < W - 180;
    const tipX = labelRight ? ux + 12 : ux - 12;
    const tipAnchor = labelRight ? 'start' : 'end';

    let distNote = `You are inside the Healthy Weight zone (${formatIdealRange(metrics.minIdealKg, metrics.maxIdealKg)})!`;
    if (userW < metrics.minIdealKg) {
      const diff = Math.round((metrics.minIdealKg - userW) * 10) / 10;
      distNote = `About ${formatWeightDisplay(diff)} below your Healthy Weight zone (${formatIdealRange(metrics.minIdealKg, metrics.maxIdealKg)}).`;
    } else if (userW > metrics.maxIdealKg) {
      const diff = Math.round((userW - metrics.maxIdealKg) * 10) / 10;
      distNote = `About ${formatWeightDisplay(diff)} above your Healthy Weight zone (${formatIdealRange(metrics.minIdealKg, metrics.maxIdealKg)}).`;
    }
    $('#bmi-chart-position-note').textContent = `BMI ${metrics.bmi.toFixed(1)} (${metrics.bmiLabel}) · ${distNote}`;

    $('#bmi-matrix-chart').innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" class="bmi-matrix-svg" role="img" aria-label="Healthy BMI Chart by Weight and Height">
        <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="10" fill="var(--bg-elevated)" />
        <polygon points="${polyUnder}" fill="#38BDF8" opacity="0.28"/>
        <polygon points="${polyHealthy}" fill="#10B981" opacity="0.34"/>
        <polygon points="${polyOver}" fill="#F59E0B" opacity="0.30"/>
        <polygon points="${polyObese}" fill="#EF4444" opacity="0.26"/>

        ${gridW}
        ${gridH}

        <!-- Zone Labels -->
        <text x="${xOf(48).toFixed(1)}" y="${yOf(192).toFixed(1)}" font-size="11" font-weight="800" fill="#0369A1">UNDER</text>
        <text x="${xOf(67).toFixed(1)}" y="${yOf(182).toFixed(1)}" font-size="12" font-weight="800" fill="#047857">HEALTHY</text>
        <text x="${xOf(85).toFixed(1)}" y="${yOf(173).toFixed(1)}" font-size="11" font-weight="800" fill="#B45309">OVER</text>
        <text x="${xOf(108).toFixed(1)}" y="${yOf(162).toFixed(1)}" font-size="11" font-weight="800" fill="#B91C1C">OBESE</text>

        <!-- Crosshairs to user's weight & height -->
        <line x1="${ux.toFixed(1)}" y1="${uy.toFixed(1)}" x2="${ux.toFixed(1)}" y2="${H - padB}" stroke="#0F172A" stroke-width="1.5" stroke-dasharray="4 3" opacity="0.55"/>
        <line x1="${padL}" y1="${uy.toFixed(1)}" x2="${ux.toFixed(1)}" y2="${uy.toFixed(1)}" stroke="#0F172A" stroke-width="1.5" stroke-dasharray="4 3" opacity="0.55"/>

        <!-- Pulsing User Pin -->
        <circle cx="${ux.toFixed(1)}" cy="${uy.toFixed(1)}" r="9" fill="#146350" class="bmi-pin-pulse"/>
        <circle cx="${ux.toFixed(1)}" cy="${uy.toFixed(1)}" r="7" fill="#146350" stroke="#ffffff" stroke-width="2.5"/>

        <!-- Floating User Tag -->
        <text x="${tipX.toFixed(1)}" y="${(uy - 10).toFixed(1)}" text-anchor="${tipAnchor}" font-size="11.5" font-weight="800" fill="var(--text-primary)">
          📍 You (${formatWeightDisplay(userW)} · BMI ${metrics.bmi.toFixed(1)})
        </text>

        <!-- Axis Titles -->
        <text x="${(padL + plotW / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--text-secondary)">Weight (${isImp ? 'lbs' : 'kg'}) →</text>
        <text x="16" y="${(padT + plotH / 2).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--text-secondary)" transform="rotate(-90 16 ${(padT + plotH / 2).toFixed(1)})">Height (${isImp ? 'ft / in' : 'cm'}) →</text>
      </svg>
    `;

    // Healthy Weight by Height Reference Table
    $('#bmi-table-unit-badge').textContent = isImp ? 'Imperial (lb / ft)' : 'Metric (kg / cm)';
    const refHeights = [150, 155, 160, 165, 170, 175, 180, 185, 190, 195];
    const closestH = refHeights.reduce((best, curr) => Math.abs(curr - userH) < Math.abs(best - userH) ? curr : best, refHeights[0]);
    const fmtW = (kg) => isImp ? `${Math.round(kg * 2.20462)} lb` : `${Math.round(kg)} kg`;

    $('#bmi-ref-tbody').innerHTML = refHeights.map((cm) => {
      const hm2 = Math.pow(cm / 100, 2);
      const w18 = 18.5 * hm2;
      const w249 = 24.9 * hm2;
      const w299 = 29.9 * hm2;
      const isUser = cm === closestH;
      return `
        <tr class="${isUser ? 'user-height-row' : ''}">
          <td>${isUser ? '📍 ' : ''}${formatHeightShort(cm)}</td>
          <td>&lt; ${fmtW(w18)}</td>
          <td class="healthy-col">${fmtW(w18)} – ${fmtW(w249)}</td>
          <td>${fmtW(w249 + 0.5)} – ${fmtW(w299)}</td>
          <td>≥ ${fmtW(30 * hm2)}</td>
        </tr>
      `;
    }).join('');
  }

  function evaluateHealthConditions(metrics) {
    const v = state.vitals;
    const p = state.profile;
    const heightCm = Math.max(100, Number(p.heightCm) || 175);
    const whtr = Math.round((v.waistCm / heightCm) * 100) / 100;
    const actions = [];
    let deductions = 0;

    // 1. Blood Pressure & Resting Heart Rate
    let bpStatus = 'healthy', bpLabel = 'Normal BP', bpText = 'Blood pressure is within the ideal ACC/AHA range (<120/80 mmHg).';
    if (v.bpSys >= 140 || v.bpDia >= 90) {
      bpStatus = 'danger'; bpLabel = 'High BP (Stage 2)'; deductions += 22;
      bpText = 'Reading falls in Stage 2 Hypertension range (≥140/90). Please consult a physician and monitor daily.';
      actions.push({ tag: '💓 BP Care', title: 'Reduce Sodium & Boost Potassium', text: 'Limit salt under 1,500–2,000mg/day; eat potassium-rich spinach, avocado, bananas & walk 30 min daily.' });
    } else if (v.bpSys >= 130 || v.bpDia >= 80) {
      bpStatus = 'warn'; bpLabel = 'Stage 1 Elevated BP'; deductions += 12;
      bpText = 'Borderline / Stage 1 Hypertension (130–139 or 80–89 mmHg). Lifestyle adjustments strongly help.';
      actions.push({ tag: '💓 BP Watch', title: 'DASH-Style Heart Habits', text: 'Pair Mediterranean/high-fiber meals with brisk walking and box-breathing stress recovery.' });
    } else if (v.bpSys >= 120 && v.bpDia < 80) {
      bpStatus = 'info'; bpLabel = 'Elevated BP'; deductions += 5;
      bpText = 'Slightly above optimal (120–129 / <80 mmHg). Great time for preventive cardio and hydration.';
    } else if (v.bpSys < 90 || v.bpDia < 60) {
      bpStatus = 'warn'; bpLabel = 'Low BP (Hypotension)'; deductions += 8;
      bpText = 'Blood pressure is below 90/60 mmHg. Ensure adequate hydration and electrolytes; check if dizzy.';
      actions.push({ tag: '💧 Hydration', title: 'Maintain Electrolytes & Fluids', text: 'Drink water or coconut water steadily and avoid sudden standing if lightheaded.' });
    }

    let rhrNote = 'Optimal resting pulse';
    if (v.rhr < 60) rhrNote = 'Athletic / low resting pulse';
    else if (v.rhr > 100) {
      rhrNote = 'Elevated resting heart rate (>100 bpm)';
      deductions += 10;
      if (bpStatus === 'healthy') bpStatus = 'warn';
      actions.push({ tag: '❤️ Pulse', title: 'Check Elevated Resting Heart Rate', text: 'Reduce excess caffeine, prioritize 7–9h sleep, and check with a clinician if persistently >100 bpm.' });
    } else if (v.rhr > 80) {
      rhrNote = 'Slightly high normal—cardio helps lower RHR';
      deductions += 3;
    }

    // 2. Blood Sugar & Diabetes Screening (Fasting Glucose + HbA1c)
    let sugarStatus = 'healthy', sugarLabel = 'Healthy Glucose', sugarText = 'Fasting blood sugar and HbA1c are both in the healthy non-diabetic range.';
    if (v.glucose >= 126 || v.hba1c >= 6.5) {
      sugarStatus = 'danger'; sugarLabel = 'Diabetes Range'; deductions += 22;
      sugarText = 'Fasting glucose ≥126 mg/dL or HbA1c ≥6.5% falls in the diabetic screening range. Schedule a medical evaluation.';
      actions.push({ tag: '🩸 Glycemic', title: 'Low-Glycemic Meals & Post-Meal Walks', text: 'Prioritize high-fiber vegetables, legumes, lean proteins, and a 15-min walk after meals.' });
    } else if (v.glucose >= 100 || v.hba1c >= 5.7) {
      sugarStatus = 'warn'; sugarLabel = 'Prediabetes Watch'; deductions += 12;
      sugarText = 'Fasting glucose (100–125) or HbA1c (5.7–6.4%) indicates early insulin resistance—highly reversible with diet & exercise!';
      actions.push({ tag: '🩸 Blood Sugar', title: 'Boost Fiber & Strength Training', text: 'Aim for 30g+ daily fiber (oats, chia, chickpeas, greens) and 3×/week resistance workouts.' });
    } else if (v.glucose < 70) {
      sugarStatus = 'warn'; sugarLabel = 'Low Blood Sugar'; deductions += 10;
      sugarText = 'Fasting glucose under 70 mg/dL (hypoglycemia range). Avoid overly long fasting windows.';
    }

    // 3. Cholesterol & Lipid Profile
    const hdlMin = p.gender === 'female' ? 50 : 40;
    let lipidStatus = 'healthy', lipidLabel = 'Healthy Lipids', lipidText = 'Total cholesterol, LDL, HDL, and triglycerides are all in favorable heart-healthy zones.';
    if (v.cholTotal >= 240 || v.ldl >= 160 || v.trig >= 200) {
      lipidStatus = 'danger'; lipidLabel = 'High Lipid Risk'; deductions += 18;
      lipidText = 'Elevated LDL (≥160), Total (≥240), or Triglycerides (≥200 mg/dL). Discuss lipid management with a doctor.';
      actions.push({ tag: '🧪 Lipids', title: 'Omega-3 & Soluble Fiber Boost', text: 'Add salmon/mackerel/chia/flaxseeds and oats/beans daily while cutting refined sugars and saturated fats.' });
    } else if (v.cholTotal >= 200 || v.ldl >= 130 || v.trig >= 150 || v.hdl < hdlMin) {
      lipidStatus = 'warn'; lipidLabel = 'Borderline Lipids'; deductions += 10;
      lipidText = 'One or more cholesterol markers are borderline (or HDL is low). Healthy fats and aerobic exercise raise HDL and trim LDL.';
      actions.push({ tag: '🧪 Cholesterol', title: 'Swap Saturated Fats for Olive Oil & Nuts', text: 'Focus on olive oil, walnuts/avocado, legumes, and 150 min/week of brisk cardio.' });
    }

    // 4. Body Composition (BMI + Waist-to-Height Ratio)
    let bodyStatus = 'healthy', bodyLabel = `${metrics.bmiLabel} BMI`, bodyText = `BMI ${metrics.bmi.toFixed(1)} and Waist-to-Height Ratio ${whtr.toFixed(2)} reflect balanced body composition.`;
    if (metrics.bmi >= 30 || whtr >= 0.6) {
      bodyStatus = 'danger'; bodyLabel = 'High Metabolic Load'; deductions += 15;
      bodyText = `BMI ${metrics.bmi.toFixed(1)} / WHtR ${whtr.toFixed(2)} (target <0.50). Steady calorie deficit and daily walking yield strong metabolic gains.`;
      actions.push({ tag: '⚖️ Weight', title: 'Sustainable 450 kcal Deficit Plan', text: 'Select the "Lose Weight" goal in Health Profile and follow a 2-Week or Monthly Meal Deal.' });
    } else if (metrics.bmi >= 25 || whtr >= 0.5) {
      bodyStatus = 'warn'; bodyLabel = 'Moderate Central Weight'; deductions += 7;
      bodyText = `BMI ${metrics.bmi.toFixed(1)} / WHtR ${whtr.toFixed(2)} (optimal WHtR <0.50). High-protein whole foods + core strength trim visceral fat.`;
    } else if (metrics.bmi < 18.5) {
      bodyStatus = 'info'; bodyLabel = 'Underweight BMI'; deductions += 7;
      bodyText = `BMI ${metrics.bmi.toFixed(1)} is below 18.5. Add nutrient-dense healthy fats (avocado, seeds, eggs, salmon) and strength sets.`;
    }

    // 5. Oxygen, Hemoglobin & Sleep Recovery
    const hbMin = p.gender === 'female' ? 12.0 : 13.5;
    const hbMax = p.gender === 'female' ? 15.5 : 17.5;
    let vitalStatus = 'healthy', vitalLabel = 'Strong Vitals & Sleep';
    const vitalNotes = [];

    if (v.spo2 <= 90) {
      vitalStatus = 'danger'; vitalLabel = 'Low Oxygen Alert'; deductions += 25;
      vitalNotes.push(`SpO₂ ${v.spo2}% is critically low (normal 95–100%)—seek urgent medical evaluation.`);
    } else if (v.spo2 < 95) {
      vitalStatus = 'warn'; vitalLabel = 'Borderline SpO₂'; deductions += 10;
      vitalNotes.push(`SpO₂ ${v.spo2}% is slightly below 95%. Recheck calmly and consult a doctor if short of breath.`);
    }

    if (v.hemoglobin < hbMin) {
      if (vitalStatus === 'healthy') { vitalStatus = 'warn'; vitalLabel = 'Low Hemoglobin'; }
      deductions += 10;
      vitalNotes.push(`Hemoglobin ${v.hemoglobin} g/dL is below typical ${p.gender === 'female' ? 'female' : 'male'} range (${hbMin}–${hbMax}).`);
      actions.push({ tag: '🩸 Iron', title: 'Iron + Vitamin C Pairing', text: 'Eat spinach, lentils, lean beef/duck/mussels paired with Vitamin C (bell pepper, lemon, orange) to boost iron uptake.' });
    } else if (v.hemoglobin > hbMax) {
      if (vitalStatus === 'healthy') { vitalStatus = 'info'; vitalLabel = 'High Hemoglobin'; }
      deductions += 5;
      vitalNotes.push(`Hemoglobin ${v.hemoglobin} g/dL is above typical range (${hbMin}–${hbMax}); stay well hydrated and review with a doctor.`);
    }

    if (v.sleepHrs < 6.5) {
      if (vitalStatus === 'healthy') { vitalStatus = 'warn'; vitalLabel = 'Sleep Deficit'; }
      deductions += 7;
      vitalNotes.push(`Sleeping ${v.sleepHrs}h/night raises cortisol and appetite hormones (aim for 7–9h).`);
      actions.push({ tag: '😴 Sleep', title: 'Wind-Down Routine for 7.5h+ Sleep', text: 'Try the Box Breathing cool-down exercise before bed and avoid caffeine 8 hours before sleep.' });
    } else if (v.sleepHrs > 9.5) {
      vitalNotes.push(`Sleep duration (${v.sleepHrs}h) is above typical 7–9h adult range.`);
    }

    const vitalText = vitalNotes.length
      ? vitalNotes.join(' ')
      : `Oxygen (${v.spo2}%), hemoglobin (${v.hemoglobin} g/dL), and sleep (${v.sleepHrs}h) all support strong energy and recovery.`;

    if (actions.length === 0) {
      actions.push({
        tag: '🌟 Keep Going',
        title: 'Maintain Your Healthy Rhythm',
        text: 'All checked blood & regular biomarkers sit in healthy ranges! Keep saving dated logs and exporting JSON monthly to track long-term wellness.'
      });
    }

    const score = Math.max(20, Math.min(100, 100 - deductions));
    const cards = [
      {
        emoji: '💓',
        title: 'Blood Pressure & Pulse',
        status: bpStatus,
        badge: bpLabel,
        metrics: [`BP: ${v.bpSys}/${v.bpDia} mmHg`, `Pulse: ${v.rhr} bpm`],
        detail: `${bpText} (${rhrNote}).`,
        range: 'Normal: BP <120/80 mmHg · Resting HR 60–80 bpm'
      },
      {
        emoji: '🩸',
        title: 'Blood Sugar & Diabetes Check',
        status: sugarStatus,
        badge: sugarLabel,
        metrics: [`Fasting Glucose: ${v.glucose} mg/dL`, `HbA1c: ${v.hba1c}%`],
        detail: sugarText,
        range: 'Normal: Fasting 70–99 mg/dL · HbA1c <5.7%'
      },
      {
        emoji: '🧪',
        title: 'Cholesterol & Lipid Panel',
        status: lipidStatus,
        badge: lipidLabel,
        metrics: [`Total: ${v.cholTotal}`, `LDL: ${v.ldl}`, `HDL: ${v.hdl}`, `TG: ${v.trig} mg/dL`],
        detail: lipidText,
        range: `Desirable: Total <200 · LDL <100 · HDL ≥${hdlMin} · TG <150`
      },
      {
        emoji: '⚖️',
        title: 'Body Composition & Waist',
        status: bodyStatus,
        badge: bodyLabel,
        metrics: [`BMI: ${metrics.bmi.toFixed(1)}`, `WHtR: ${whtr.toFixed(2)}`, `Waist: ${v.waistCm} cm`],
        detail: bodyText,
        range: 'Healthy: BMI 18.5–24.9 · Waist-to-Height Ratio <0.50'
      },
      {
        emoji: '🫁',
        title: 'Oxygen, Hemoglobin & Sleep',
        status: vitalStatus,
        badge: vitalLabel,
        metrics: [`SpO₂: ${v.spo2}%`, `Hb: ${v.hemoglobin} g/dL`, `Sleep: ${v.sleepHrs}h`],
        detail: vitalText,
        range: `Normal: SpO₂ 95–100% · Hb ${hbMin}–${hbMax} g/dL · Sleep 7–9h`
      }
    ];

    return { score, cards, actions };
  }

  function renderCheckupPanel(metrics) {
    renderHealthyBMIChart(metrics);
    const result = evaluateHealthConditions(metrics);

    const scoreEl = $('#checkup-overall-score');
    scoreEl.textContent = result.score;
    scoreEl.className = 'score-ring-val';
    if (result.score >= 85) {
      $('#checkup-overall-label').textContent = '🌟 Optimal Health';
      $('#checkup-overall-sub').textContent = 'All key vitals & blood numbers look great';
    } else if (result.score >= 65) {
      scoreEl.classList.add('score-warn');
      $('#checkup-overall-label').textContent = '⚠️ Watch Items Found';
      $('#checkup-overall-sub').textContent = 'Review highlighted markers & tips below';
    } else {
      scoreEl.classList.add('score-danger');
      $('#checkup-overall-label').textContent = '🚨 Medical Review Advised';
      $('#checkup-overall-sub').textContent = 'Share these flagged readings with a clinician';
    }

    const badgeClassMap = {
      healthy: 'badge-healthy',
      warn: 'badge-warn',
      danger: 'badge-danger',
      info: 'badge-info'
    };

    $('#condition-cards-grid').innerHTML = result.cards.map((c) => `
      <article class="cond-card status-${c.status}">
        <div class="cond-banner">
          <div class="cond-banner-left">
            <div class="cond-emoji" aria-hidden="true">${c.emoji}</div>
            <h3>${escapeHTML(c.title)}</h3>
          </div>
          <span class="badge ${badgeClassMap[c.status] || 'badge-info'}">${escapeHTML(c.badge)}</span>
        </div>
        <div class="cond-body">
          <div class="cond-metrics-row">
            ${c.metrics.map((m) => `<span class="cond-metric-chip">${escapeHTML(m)}</span>`).join('')}
          </div>
          <p class="cond-detail">${escapeHTML(c.detail)}</p>
          <span class="cond-range-note">📏 ${escapeHTML(c.range)}</span>
        </div>
      </article>
    `).join('');

    $('#action-plan-count').textContent = `${result.actions.length} ${result.actions.length === 1 ? 'Tip' : 'Tips'}`;
    $('#checkup-action-list').innerHTML = result.actions.map((a) => `
      <div class="milestone-item">
        <span class="milestone-badge">${escapeHTML(a.tag)}</span>
        <div class="milestone-body">
          <strong>${escapeHTML(a.title)}</strong>
          <p>${escapeHTML(a.text)}</p>
        </div>
      </div>
    `).join('');
  }

  function renderMealsPanel(metrics, activeMeals) {
    const dietObj = DIET_TYPES.find((d) => d.id === state.profile.diet) || DIET_TYPES[0];
    $('#meal-plan-subtitle').textContent = `${dietObj.label} · ${capitalize(state.profile.budget)} budget · ${formatDateNice(state.activeDate)}`;

    // Allergy shield banner
    const activeAllergens = state.profile.allergies.map((id) => ALLERGENS.find((a) => a.id === id)?.label || id);
    const customAlgs = getCustomAllergyTokens();
    const allExcluded = [...activeAllergens, ...customAlgs];
    if (allExcluded.length > 0) {
      $('#allergy-banner-text').innerHTML = `<strong>Allergy Shield Active:</strong> Strictly excluding <strong>${escapeHTML(allExcluded.join(', '))}</strong> from all meal recommendations.`;
    } else {
      $('#allergy-banner-text').textContent = 'No allergies selected. Showing full meal recommendations for your diet preference.';
    }

    // Rich slot metadata with time windows, emojis & suggested drink pairings
    const slotMeta = {
      breakfast: { icon: '🌅', short: 'Breakfast', time: '7:30 – 8:30 AM', drink: '🍵 Warm Green Tea or ☕ Black Coffee', prepCue: 'Best enjoyed within 1 hour of waking to kickstart metabolism.' },
      snack1: { icon: '🍎', short: 'AM Snack', time: '10:30 – 11:00 AM', drink: '🍋 Fresh Lemon Infused Water', prepCue: 'Keep pre-portioned for steady mid-morning focus without sugar spikes.' },
      lunch: { icon: '🥗', short: 'Lunch', time: '1:00 – 2:00 PM', drink: '💧 Chilled Mint Water', prepCue: 'Plate half veggies, a quarter protein, and a quarter smart carbs.' },
      snack2: { icon: '🥑', short: 'PM Snack', time: '4:30 – 5:00 PM', drink: '🥥 Coconut Water or 🍵 Iced Herbal Tea', prepCue: 'Ideal pre-workout bridge—keeps evening hunger calm and controlled.' },
      dinner: { icon: '🌙', short: 'Dinner', time: '7:00 – 8:00 PM', drink: '🌿 Warm Ginger-Chamomile Infusion', prepCue: 'Finish 2–3 hours before bedtime for deeper recovery and digestion.' }
    };
    const budgetMeta = {
      economy: '💵 Economy',
      moderate: '⚖️ Balanced Value',
      premium: '💎 Gourmet Pick'
    };

    // Keep active slide index in bounds
    if (state.activeMealSlide < 0 || state.activeMealSlide >= activeMeals.length) {
      state.activeMealSlide = 0;
    }

    // Timeline pills bar
    $('#meal-timeline-nav').innerHTML = activeMeals.map(({ slot }, idx) => {
      const sm = slotMeta[slot.key] || { icon: '🍽️', short: slot.label };
      const isDone = Boolean(state.currentDay.eaten[slot.key]);
      const isActive = idx === state.activeMealSlide;
      return `
        <button type="button" class="timeline-pill ${isActive ? 'active' : ''} ${isDone ? 'done-meal' : ''}" data-meal-slide="${idx}" role="tab" aria-selected="${isActive}">
          <span>${isDone ? '✅' : sm.icon}</span> ${sm.short}
        </button>
      `;
    }).join('');

    $('#meal-slide-counter').textContent = `${state.activeMealSlide + 1} / ${activeMeals.length}`;

    // Sliding Floating Meal Cards
    const container = $('#meal-list');
    container.style.transform = `translateX(-${state.activeMealSlide * 100}%)`;
    container.innerHTML = activeMeals.map(({ slot, meal }, idx) => {
      const sm = slotMeta[slot.key] || { icon: '🍽️', short: slot.label, time: 'Anytime', drink: '💧 Water', prepCue: '' };
      const isEaten = Boolean(state.currentDay.eaten[slot.key]);
      const isActive = idx === state.activeMealSlide;
      const kcalTotal = Math.max(1, meal.protein * 4 + meal.carbs * 4 + meal.fat * 9);
      const pPct = Math.round(((meal.protein * 4) / kcalTotal) * 100);
      const cPct = Math.round(((meal.carbs * 4) / kcalTotal) * 100);
      const fPct = Math.max(0, 100 - pPct - cPct);
      const dailySharePct = Math.round((meal.calories / Math.max(1, metrics.targetCalories)) * 100);

      const allergenBadge = meal.allergens.length === 0
        ? '<span class="badge badge-healthy">🛡️ Top-9 Allergen Free</span>'
        : '<span class="badge badge-healthy">✅ Safe For Your Profile</span>';

      return `
        <div class="meal-slide-item">
          <article class="meal-card ${isEaten ? 'eaten' : ''} ${isActive ? 'is-active' : ''}" data-slot="${slot.key}">
            <div class="meal-banner">
              <div class="meal-head-left">
                <div class="meal-emoji-medallion" aria-hidden="true">${meal.emoji}</div>
                <div>
                  <div class="meal-slot-row">
                    <span class="meal-slot-tag">${sm.icon} ${slot.label} · ${sm.time}</span>
                    <span class="meal-prep-tag">⏱ ${meal.prepMin} min prep</span>
                    <span class="badge badge-accent">${budgetMeta[meal.budget] || '⚖️ Balanced'}</span>
                    ${allergenBadge}
                  </div>
                  <h3 class="meal-title">${escapeHTML(meal.name)}</h3>
                </div>
              </div>
              <div class="meal-price-stack">
                <div class="meal-cost-pill">💰 ${formatMoney(meal.costUSD)}</div>
                <span class="meal-kcal-chip">🔥 ${meal.calories} kcal (${dailySharePct}% day)</span>
              </div>
            </div>

            <div class="meal-body">
              <div class="macro-ribbon five-col">
                <div class="macro-ribbon-cell"><b>🔥 ${meal.calories}</b><span>Calories</span></div>
                <div class="macro-ribbon-cell"><b class="c-protein">💪 ${meal.protein}g</b><span>Protein</span></div>
                <div class="macro-ribbon-cell"><b class="c-carbs">🌾 ${meal.carbs}g</b><span>Carbs</span></div>
                <div class="macro-ribbon-cell"><b class="c-fat">🥑 ${meal.fat}g</b><span>Healthy Fat</span></div>
                <div class="macro-ribbon-cell"><b class="c-fiber">🌿 ${meal.fiber || 5}g</b><span>Fiber</span></div>
              </div>

              <div class="meal-energy-split">
                <div class="meal-split-labels">
                  <span>📊 Calorie Macro Split</span>
                  <span>💪 Protein ${pPct}% · 🌾 Carbs ${cPct}% · 🥑 Fat ${fPct}%</span>
                </div>
                <div class="ng-macro-bar">
                  <div class="ng-bar-p" style="width:${pPct}%"></div>
                  <div class="ng-bar-c" style="width:${cPct}%"></div>
                  <div class="ng-bar-f" style="width:${fPct}%"></div>
                </div>
              </div>

              <div class="meal-details-two-col">
                <div class="meal-info-pill-box tint-brand">
                  <small>✨ Key Vitamins & Minerals</small>
                  <strong>${escapeHTML(meal.vitamins || 'Vit C, Potassium, Iron')}</strong>
                </div>
                <div class="meal-info-pill-box">
                  <small>🥤 Suggested Drink & Portion</small>
                  <strong>${sm.drink} · 🍽️ 1 Full Serving</strong>
                </div>
              </div>

              <div>
                <div class="meal-section-mini-lbl">🛒 Fresh Ingredients Included</div>
                <div class="meal-ingredients" style="margin:0;">
                  ${meal.ingredients.map((ing) => `<span class="ing-tag">🥗 ${escapeHTML(ing)}</span>`).join('')}
                </div>
              </div>

              <div class="meal-prep-benefit-box">
                <div><strong>💚 Health Benefit:</strong> ${escapeHTML(meal.benefit)}</div>
                <div><strong>👨‍🍳 Serving Tip:</strong> ${sm.prepCue}</div>
              </div>

              <div class="meal-bottom">
                <div class="meal-actions">
                  <button type="button" class="btn btn-outline btn-sm" data-swap-slot="${slot.key}">↻ Swap Meal</button>
                  <button type="button" class="eaten-toggle ${isEaten ? 'checked' : ''}" data-eaten-slot="${slot.key}">
                    ${isEaten ? '✅ Eaten' : '🍽️ Mark Eaten'}
                  </button>
                </div>
                <button type="button" class="btn btn-secondary btn-sm" data-next-meal="1">
                  ${idx < activeMeals.length - 1 ? `Next: ${slotMeta[activeMeals[idx + 1].slot.key]?.icon || ''} ${activeMeals[idx + 1].slot.label} ›` : '↺ Back to Breakfast'}
                </button>
              </div>
            </div>
          </article>
        </div>
      `;
    }).join('');

    // Carousel dot indicators
    $('#meal-carousel-dots').innerHTML = activeMeals.map(({ slot }, idx) => `
      <button type="button" class="carousel-dot ${idx === state.activeMealSlide ? 'active' : ''}" data-meal-slide="${idx}" aria-label="Go to ${slot.label}"></button>
    `).join('');

    // Cost Breakdown Sidebar
    const dailyUSD = activeMeals.reduce((s, x) => s + x.meal.costUSD, 0);
    $('#cost-currency-badge').textContent = state.profile.currency;
    $('#cost-daily-total').textContent = formatMoney(dailyUSD);
    $('#cost-weekly-total').textContent = formatMoney(dailyUSD * 7);
    $('#cost-monthly-total').textContent = formatMoney(dailyUSD * 30);

    $('#cost-breakdown-list').innerHTML = activeMeals.map(({ slot, meal }) => `
      <div class="cost-row">
        <span>${meal.emoji} ${slot.label}</span>
        <strong>${formatMoney(meal.costUSD)}</strong>
      </div>
    `).join('');

    const budgetTips = {
      economy: 'Batch-cooking lentils, oats, and seasonal produce keeps your weekly food spend minimal while maximizing fiber.',
      moderate: 'Buying dry grains and seasonal greens alongside lean proteins gives the best nutrition-per-dollar balance.',
      premium: 'Consider wild-caught frozen fillets for identical omega-3 benefits at ~20% lower cost than fresh counter cuts.'
    };
    $('#cost-tip-text').textContent = budgetTips[state.profile.budget] || budgetTips.moderate;

    // Intake vs Target
    let eatenCount = 0, kcal = 0, p = 0, c = 0, f = 0, fib = 0;
    for (const { slot, meal } of activeMeals) {
      if (state.currentDay.eaten[slot.key]) {
        eatenCount += 1;
        kcal += meal.calories;
        p += meal.protein;
        c += meal.carbs;
        f += meal.fat;
        fib += (meal.fiber || 5);
      }
    }

    const fiberGoal = state.profile.gender === 'male' ? 34 : 26;
    $('#eaten-meals-count').textContent = `${eatenCount} / ${activeMeals.length} eaten`;
    $('#intake-kcal').textContent = `${kcal.toLocaleString()} / ${metrics.targetCalories.toLocaleString()} kcal`;
    $('#intake-protein').textContent = `${p}g / ${metrics.proteinG}g`;
    $('#intake-carbs').textContent = `${c}g / ${metrics.carbsG}g`;
    $('#intake-fat').textContent = `${f}g / ${metrics.fatG}g`;
    $('#intake-fiber').textContent = `${fib}g / ${fiberGoal}g`;

    $('#bar-intake-kcal').style.width = `${Math.min(100, (kcal / Math.max(1, metrics.targetCalories)) * 100)}%`;
    $('#bar-intake-protein').style.width = `${Math.min(100, (p / Math.max(1, metrics.proteinG)) * 100)}%`;
    $('#bar-intake-carbs').style.width = `${Math.min(100, (c / Math.max(1, metrics.carbsG)) * 100)}%`;
    $('#bar-intake-fat').style.width = `${Math.min(100, (f / Math.max(1, metrics.fatG)) * 100)}%`;
    $('#bar-intake-fiber').style.width = `${Math.min(100, (fib / Math.max(1, fiberGoal)) * 100)}%`;
  }

  // =========================================================================
  // Multi-Horizon Meal Deals Engine (2 Weeks / Monthly / Yearly)
  // =========================================================================
  function buildRotatingDealDay(dayIndex, profile = state.profile) {
    const mealsBySlot = {};
    const mealList = [];
    let totalCostUSD = 0;
    let totalCalories = 0;
    let totalProtein = 0;
    let totalCarbs = 0;
    let totalFat = 0;
    let totalFiber = 0;

    // Prime offsets per slot create natural multi-week variety across available safe meals
    const slotStrides = [1, 2, 1, 3, 2];
    SLOTS.forEach((slot, sIdx) => {
      const pool = getEligibleMealsForSlot(slot.key, profile);
      const pickIdx = (dayIndex * slotStrides[sIdx] + sIdx) % pool.length;
      const meal = pool[pickIdx];
      mealsBySlot[slot.key] = meal.id;
      mealList.push({ slot, meal });
      totalCostUSD += meal.costUSD;
      totalCalories += meal.calories;
      totalProtein += meal.protein;
      totalCarbs += meal.carbs;
      totalFat += meal.fat;
      totalFiber += (meal.fiber || 5);
    });

    return {
      dayIndex,
      mealsBySlot,
      mealList,
      totalCostUSD: Math.round(totalCostUSD * 100) / 100,
      totalCalories,
      totalProtein,
      totalCarbs,
      totalFat,
      totalFiber
    };
  }

  function computeMealDealPackage(horizonKey, metrics, profile = state.profile) {
    const cfg = DEAL_HORIZONS[horizonKey] || DEAL_HORIZONS.monthly;
    const sampleCount = cfg.key === '2weeks' ? 14 : (cfg.key === 'monthly' ? 30 : 24);
    const sampleDays = Array.from({ length: sampleCount }, (_, i) => buildRotatingDealDay(i, profile));

    const avgDailyUSD = sampleDays.reduce((s, d) => s + d.totalCostUSD, 0) / sampleDays.length;
    const avgDailyCalories = Math.round(sampleDays.reduce((s, d) => s + d.totalCalories, 0) / sampleDays.length);
    const avgDailyProteinG = Math.round(sampleDays.reduce((s, d) => s + d.totalProtein, 0) / sampleDays.length);
    const avgDailyCarbsG = Math.round(sampleDays.reduce((s, d) => s + d.totalCarbs, 0) / sampleDays.length);
    const avgDailyFatG = Math.round(sampleDays.reduce((s, d) => s + d.totalFat, 0) / sampleDays.length);
    const avgDailyFiberG = Math.round(sampleDays.reduce((s, d) => s + d.totalFiber, 0) / sampleDays.length);

    const regularTotalUSD = Math.round(avgDailyUSD * cfg.days * 100) / 100;
    const dealTotalUSD = Math.round(regularTotalUSD * (1 - cfg.discount) * 100) / 100;
    const savingsUSD = Math.round((regularTotalUSD - dealTotalUSD) * 100) / 100;
    const effectiveDailyUSD = Math.round((dealTotalUSD / cfg.days) * 100) / 100;

    // Aggregate recurring grocery staples (already 100% allergy-safe & diet-matched)
    const ingFreq = new Map();
    for (const day of sampleDays) {
      for (const { meal } of day.mealList) {
        for (const rawIng of meal.ingredients) {
          const clean = rawIng.replace(/\s*\([^)]*\)/g, '').trim();
          ingFreq.set(clean, (ingFreq.get(clean) || 0) + 1);
        }
      }
    }
    const topGroceries = Array.from(ingFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map(([name, count]) => ({ name, count }));

    // Goal-based health milestones across the selected duration
    const milestones = buildDealMilestones(cfg.key, metrics, profile);

    return {
      cfg,
      sampleDays,
      avgDailyUSD,
      avgDailyCalories,
      avgDailyProteinG,
      avgDailyCarbsG,
      avgDailyFatG,
      avgDailyFiberG,
      regularTotalUSD,
      dealTotalUSD,
      savingsUSD,
      effectiveDailyUSD,
      topGroceries,
      milestones
    };
  }

  function buildDealMilestones(horizonKey, metrics, profile) {
    const startKg = Number(profile.weightKg) || 70;
    const goal = profile.goal;

    const projectWeight = (weeks) => {
      if (goal === 'lose') {
        const delta = Math.min(weeks * 0.45, Math.max(0, startKg - metrics.minIdealKg));
        return Math.round((startKg - delta) * 10) / 10;
      }
      if (goal === 'build') {
        const delta = Math.min(weeks * 0.2, 8);
        return Math.round((startKg + delta) * 10) / 10;
      }
      return startKg;
    };

    if (horizonKey === '2weeks') {
      return [
        {
          tag: 'Day 3–5',
          title: 'Digestion & Energy Stabilization',
          text: `Allergy-safe ${DIET_TYPES.find((d) => d.id === profile.diet)?.label || profile.diet} meals reduce bloating and afternoon energy crashes.`
        },
        {
          tag: 'Day 7',
          title: `Week 1 Check-In · Est. ${formatWeightDisplay(projectWeight(1))}`,
          text: `Target ${metrics.targetCalories.toLocaleString()} kcal/day and ${metrics.waterL.toFixed(1)}L daily hydration established.`
        },
        {
          tag: 'Day 14',
          title: `2-Week Milestone · Est. ${formatWeightDisplay(projectWeight(2))}`,
          text: goal === 'lose'
            ? 'Steady ~0.8–1.0 kg fat-loss trajectory while preserving lean protein intake.'
            : goal === 'build'
              ? 'Improved workout recovery and consistent protein surplus for lean strength.'
              : 'Consistent metabolic rhythm, routine hydration, and predictable weekly food spend.'
        }
      ];
    }

    if (horizonKey === 'monthly') {
      return [
        {
          tag: 'Week 1',
          title: 'Routine & Allergy Shield Lock-In',
          text: 'Master your core 5-meal rhythm and batch-prep staple proteins & grains.'
        },
        {
          tag: 'Week 2',
          title: `Mid-Month Check · Est. ${formatWeightDisplay(projectWeight(2))}`,
          text: 'Expanded meal rotation prevents palate fatigue while keeping macros on target.'
        },
        {
          tag: 'Week 4 (Day 30)',
          title: `30-Day Transformation · Est. ${formatWeightDisplay(projectWeight(4.3))}`,
          text: goal === 'lose'
            ? 'Noticeable waistline and stamina improvements with ~14% monthly grocery savings.'
            : goal === 'build'
              ? 'Measurable strength gains across compound sets paired with steady protein intake.'
              : 'Sustainable 30-day wellness habit formed with balanced energy & cardiovascular support.'
        }
      ];
    }

    // Yearly milestones
    return [
      {
        tag: 'Month 1',
        title: `Foundation · Est. ${formatWeightDisplay(projectWeight(4.3))}`,
        text: 'Establish allergy-safe pantry staples and daily workout cadence.'
      },
      {
        tag: 'Month 3 (Q1)',
        title: `Quarter 1 · Est. ${formatWeightDisplay(projectWeight(13))}`,
        text: 'Visible body-composition progress; rotate into next seasonal produce deals.'
      },
      {
        tag: 'Month 6 (Mid-Year)',
        title: `Half-Year · Est. ${formatWeightDisplay(projectWeight(26))}`,
        text: 'Strong cardiovascular endurance, consistent lipid/glycemic habits, and major grocery savings.'
      },
      {
        tag: 'Month 12 (Year 1)',
        title: `Annual Goal · Est. ${formatWeightDisplay(projectWeight(52))}`,
        text: 'Full 4-season lifestyle mastery with up to 22% annual savings vs. ad-hoc daily buying.'
      }
    ];
  }

  function renderMealDealsPanel(metrics) {
    const activeHorizon = DEAL_HORIZONS[state.profile.planDuration] ? state.profile.planDuration : 'monthly';
    const pkg = computeMealDealPackage(activeHorizon, metrics);
    const dietObj = DIET_TYPES.find((d) => d.id === state.profile.diet) || DIET_TYPES[0];
    const goalLabels = {
      lose: 'Weight Loss',
      maintain: 'Healthy Maintenance',
      build: 'Lean Muscle',
      wellness: 'Heart & Longevity'
    };

    // Keep subcycle index in bounds when switching horizon
    if (state.dealSubcycleIdx >= pkg.cfg.subcycles.length) {
      state.dealSubcycleIdx = 0;
    }

    // Highlight active horizon tab
    $$('#deal-horizon-tabs .horizon-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.horizon === activeHorizon);
    });

    const allergyCount = state.profile.allergies.length + getCustomAllergyTokens().length;
    $('#deal-subtitle').textContent = `Calculated for ${capitalize(state.profile.gender)}, ${formatWeightDisplay(state.profile.weightKg)}, ${dietObj.label}, ${capitalize(state.profile.budget)} budget${allergyCount ? ` · ${allergyCount} allergy filter(s)` : ''}.`;

    // Hero Deal Card
    $('#deal-hero-badges').innerHTML = `
      <span class="badge badge-healthy">Save ${Math.round(pkg.cfg.discount * 100)}% Bulk Deal</span>
      <span class="badge badge-accent">${escapeHTML(dietObj.label)}</span>
      <span class="badge badge-info">${allergyCount > 0 ? `🛡️ ${allergyCount} Allergy-Safe` : 'No Allergens Blocked'}</span>
    `;
    $('#deal-hero-title').textContent = pkg.cfg.title;
    $('#deal-hero-desc').textContent = `${pkg.cfg.tagline} Tailored to your ${metrics.targetCalories.toLocaleString()} kcal/day target (${metrics.proteinG}g protein/day) and ${capitalize(state.profile.budget)} budget tier.`;

    const schedBtnLabel = activeHorizon === '2weeks'
      ? '📅 Add Next 14 Days to Date Trace'
      : activeHorizon === 'monthly'
        ? '📅 Add Next 30 Days to Date Trace'
        : '📅 Schedule Month 1 (30d) to Date Trace';
    $('#btn-schedule-deal').textContent = schedBtnLabel;

    $('#deal-hero-metrics').innerHTML = `
      <div class="deal-metric-box highlight">
        <span class="deal-metric-lbl">💰 ${pkg.cfg.shortLabel} Deal Price</span>
        <span class="deal-metric-val">${formatMoney(pkg.dealTotalUSD)}</span>
        <span class="deal-metric-sub">Regular: ${formatMoney(pkg.regularTotalUSD)}</span>
      </div>
      <div class="deal-metric-box">
        <span class="deal-metric-lbl">🏷️ Effective Daily Cost</span>
        <span class="deal-metric-val">${formatMoney(pkg.effectiveDailyUSD)} / day</span>
        <span class="deal-metric-sub">You save ${formatMoney(pkg.savingsUSD)}</span>
      </div>
      <div class="deal-metric-box">
        <span class="deal-metric-lbl">🔥 Daily Nutrition Avg</span>
        <span class="deal-metric-val">${pkg.avgDailyCalories.toLocaleString()} kcal</span>
        <span class="deal-metric-sub">💪 ${pkg.avgDailyProteinG}g P · 🌾 ${pkg.avgDailyCarbsG}g C · 🥑 ${pkg.avgDailyFatG}g F</span>
      </div>
      <div class="deal-metric-box">
        <span class="deal-metric-lbl">🌿 Fiber & Total Meals</span>
        <span class="deal-metric-val">${(pkg.cfg.days * 5).toLocaleString()} meals</span>
        <span class="deal-metric-sub">🌿 ${pkg.avgDailyFiberG}g fiber/day · ${pkg.cfg.days} days</span>
      </div>
    `;

    // Side-by-Side Comparison Cards (2 Weeks vs Monthly vs Yearly) with tinted headers & macro ribbons
    const dealRibbons = {
      '2weeks': '⚡ Quick Reset',
      monthly: '⭐ Most Popular',
      yearly: '🏆 Best Value'
    };
    $('#deal-compare-grid').innerHTML = ['2weeks', 'monthly', 'yearly'].map((key) => {
      const p = computeMealDealPackage(key, metrics);
      const selected = key === activeHorizon;
      return `
        <div class="deal-compare-card ${selected ? 'selected' : ''}" data-select-horizon="${key}" role="button" tabindex="0">
          <div class="deal-compare-head">
            <div class="compare-top">
              <span class="deal-card-ribbon">${dealRibbons[key]}</span>
              <span class="badge ${selected ? 'badge-healthy' : 'badge-accent'}">Save ${Math.round(p.cfg.discount * 100)}%</span>
            </div>
            <div style="margin-top:10px;">
              <strong>${p.cfg.shortLabel} Meal Deal · ${p.cfg.days} Days</strong>
              <div style="margin-top:4px;">
                <span class="compare-price">${formatMoney(p.dealTotalUSD)}</span>
                <span class="compare-strike">${formatMoney(p.regularTotalUSD)}</span>
              </div>
            </div>
          </div>
          <div class="deal-compare-body">
            <div class="compare-meta">
              💰 <strong>${formatMoney(p.effectiveDailyUSD)}</strong>/day · Save <strong>${formatMoney(p.savingsUSD)}</strong>
            </div>
            <div class="macro-ribbon" style="margin-bottom:0;">
              <div class="macro-ribbon-cell"><b>🔥 ${p.avgDailyCalories}</b><span>kcal/d</span></div>
              <div class="macro-ribbon-cell"><b class="c-protein">💪 ${p.avgDailyProteinG}g</b><span>Protein</span></div>
              <div class="macro-ribbon-cell"><b class="c-carbs">🌾 ${p.avgDailyCarbsG}g</b><span>Carbs</span></div>
              <div class="macro-ribbon-cell"><b class="c-fiber">🌿 ${p.avgDailyFiberG}g</b><span>Fiber</span></div>
            </div>
            <div class="deal-card-cta">${selected ? '✓ Active Selected Plan' : `Select ${p.cfg.shortLabel} Deal →`}</div>
          </div>
        </div>
      `;
    }).join('');

    // Subcycle pills (Week 1/2, Weeks 1-4, or 4 Seasons)
    const activeSub = pkg.cfg.subcycles[state.dealSubcycleIdx];
    $('#deal-schedule-title').textContent = activeHorizon === 'yearly'
      ? `Seasonal Blueprint — ${activeSub.label}`
      : `Rotating Schedule — ${activeSub.label}`;
    $('#deal-schedule-sub').textContent = activeHorizon === 'yearly'
      ? `${activeSub.months} · Signature rotating days for this quarter`
      : `Click "Use Today" on any day to load those 5 meals into ${formatDateNice(state.activeDate)}.`;

    $('#deal-subcycle-pills').innerHTML = pkg.cfg.subcycles.map((sub, idx) => `
      <button type="button" class="pill-btn ${idx === state.dealSubcycleIdx ? 'active' : ''}" data-subcycle-idx="${idx}">
        ${escapeHTML(sub.label)}
      </button>
    `).join('');

    // Render schedule cards for the selected subcycle
    const visibleDays = pkg.sampleDays.slice(activeSub.startDay, activeSub.startDay + activeSub.count);
    $('#deal-schedule-grid').innerHTML = visibleDays.map((day, idx) => {
      const displayDayLabel = activeHorizon === 'yearly'
        ? `Rotation Day ${idx + 1}`
        : `Day ${day.dayIndex + 1} · ${formatDateNice(shiftDateISO(state.activeDate, day.dayIndex))}`;

      const bf = day.mealList[0].meal;
      const ln = day.mealList[2].meal;
      const dn = day.mealList[4].meal;
      const sn1 = day.mealList[1].meal;
      const sn2 = day.mealList[3].meal;
      const discountedDayUSD = day.totalCostUSD * (1 - pkg.cfg.discount);

      return `
        <div class="schedule-day-card">
          <div class="schedule-day-head">
            <span class="schedule-day-title">${displayDayLabel}</span>
            <span class="schedule-day-cost">${formatMoney(discountedDayUSD)}</span>
          </div>
          <div class="schedule-day-body">
            <ul class="schedule-meals-mini">
              <li><strong>BF</strong><span>${bf.emoji} ${escapeHTML(bf.name)}</span></li>
              <li><strong>LN</strong><span>${ln.emoji} ${escapeHTML(ln.name)}</span></li>
              <li><strong>DN</strong><span>${dn.emoji} ${escapeHTML(dn.name)}</span></li>
              <li><strong>SN</strong><span>${sn1.emoji} ${escapeHTML(sn1.name)} + ${sn2.emoji} ${escapeHTML(sn2.name)}</span></li>
            </ul>
            <div class="schedule-day-foot">
              <span>🔥 ${day.totalCalories} kcal · 💪 ${day.totalProtein}g · 🌾 ${day.totalCarbs}g · 🌿 ${day.totalFiber}g</span>
              <button type="button" class="btn btn-secondary btn-sm" data-apply-deal-day="${day.dayIndex}">Use Today</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    // Milestones & Bulk Shopping List
    $('#deal-goal-badge').textContent = goalLabels[state.profile.goal] || 'Wellness';
    $('#deal-milestone-list').innerHTML = pkg.milestones.map((m) => `
      <div class="milestone-item">
        <span class="milestone-badge">${escapeHTML(m.tag)}</span>
        <div class="milestone-body">
          <strong>${escapeHTML(m.title)}</strong>
          <p>${escapeHTML(m.text)}</p>
        </div>
      </div>
    `).join('');

    $('#deal-grocery-scope').textContent = `${pkg.cfg.shortLabel} · Allergy-Safe`;
    $('#deal-grocery-list').innerHTML = pkg.topGroceries.map((item) => `
      <span class="grocery-chip">${escapeHTML(item.name)} <b>×${item.count}</b></span>
    `).join('');
  }

  function scheduleDealIntoDateTrace() {
    const horizon = DEAL_HORIZONS[state.profile.planDuration] ? state.profile.planDuration : 'monthly';
    const daysToLog = horizon === '2weeks' ? 14 : 30; // 14d for 2-week deal, 30d for monthly or Month-1 of yearly
    const metrics = computeMetrics();
    const pkg = computeMealDealPackage(horizon, metrics);
    let added = 0;

    for (let i = 0; i < daysToLog; i++) {
      const targetDate = shiftDateISO(state.activeDate, i);
      const dayPlan = buildRotatingDealDay(i, state.profile);
      const discountedCostUSD = Math.round(dayPlan.totalCostUSD * (1 - pkg.cfg.discount) * 100) / 100;

      // Preserve eaten/workout progress if date already exists, otherwise create clean planned entry
      const existing = state.logsByDate[targetDate];
      state.logsByDate[targetDate] = {
        date: targetDate,
        savedAt: new Date().toISOString(),
        profileSnapshot: {
          gender: state.profile.gender,
          age: state.profile.age,
          weightKg: state.profile.weightKg,
          heightCm: state.profile.heightCm,
          activity: state.profile.activity,
          goal: state.profile.goal,
          diet: state.profile.diet,
          budget: state.profile.budget,
          currency: state.profile.currency,
          planDuration: state.profile.planDuration,
          allergies: [...state.profile.allergies],
          customAllergies: state.profile.customAllergies
        },
        metrics: {
          bmi: metrics.bmi,
          bmiLabel: metrics.bmiLabel,
          targetCalories: metrics.targetCalories,
          caloriesEaten: existing?.metrics?.caloriesEaten || 0,
          dailyCostUSD: discountedCostUSD,
          workoutMinutes: existing?.metrics?.workoutMinutes || 0,
          workoutSetsDone: existing?.metrics?.workoutSetsDone || 0,
          workoutKcalBurned: existing?.metrics?.workoutKcalBurned || 0
        },
        notes: existing?.notes || `${pkg.cfg.shortLabel} Meal Deal · Day ${i + 1}`,
        meals: { ...dayPlan.mealsBySlot },
        eaten: existing?.eaten ? { ...existing.eaten } : {},
        exerciseSets: existing?.exerciseSets ? { ...existing.exerciseSets } : {}
      };
      added += 1;
    }

    saveToStorage();
    loadDateIntoWorkspace(state.activeDate);
    showToast(`Added ${added} days of your ${pkg.cfg.shortLabel} Meal Deal to Date Trace!`);
  }

  // =========================================================================
  // Vegetables, Fruits & Nuts Nutrition Guide Page
  // =========================================================================
  function isProduceSafe(item) {
    const blocked = new Set(state.profile.allergies || []);
    for (const alg of item.allergens || []) {
      if (blocked.has(alg)) return false;
    }
    const customTokens = getCustomAllergyTokens();
    if (customTokens.length > 0) {
      const hay = `${item.name} ${item.benefit}`.toLowerCase();
      for (const tok of customTokens) {
        if (hay.includes(tok)) return false;
      }
    }
    return true;
  }

  function renderNutritionGuidePanel() {
    const cat = state.nutritionCategory;
    const query = state.nutritionSearch.trim().toLowerCase();
    const sortBy = state.nutritionSort;
    const safeOnly = state.nutritionSafeOnly;

    let items = NUTRITION_GUIDE.filter((item) => {
      if (cat !== 'all' && item.category !== cat) return false;
      if (safeOnly && !isProduceSafe(item)) return false;
      if (query) {
        const hay = `${item.name} ${item.category} ${item.vitamins} ${item.benefit}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    if (sortBy === 'protein') items = [...items].sort((a, b) => b.protein - a.protein);
    else if (sortBy === 'fiber') items = [...items].sort((a, b) => b.fiber - a.fiber);
    else if (sortBy === 'calories_asc') items = [...items].sort((a, b) => a.calories - b.calories);
    else if (sortBy === 'fat') items = [...items].sort((a, b) => b.fat - a.fat);
    else if (sortBy === 'name') items = [...items].sort((a, b) => a.name.localeCompare(b.name));

    const safeTotal = items.filter(isProduceSafe).length;
    $('#ng-count-shown').textContent = items.length;
    $('#ng-count-safe').textContent = safeTotal;

    const catMeta = {
      vegetable: { label: '🥦 Vegetable', badge: 'badge-healthy' },
      fruit: { label: '🍓 Fruit', badge: 'badge-warn' },
      nut: { label: '🥜 Nut / Seed', badge: 'badge-accent' },
      meat: { label: '🥩 Meat', badge: 'badge-danger' },
      fish: { label: '🐟 Fish & Seafood', badge: 'badge-info' },
      egg: { label: '🥚 Eggs', badge: 'badge-warn' },
      drink: { label: '🥤 Drink', badge: 'badge-info' }
    };

    const grid = $('#nutrition-guide-grid');
    if (items.length === 0) {
      grid.innerHTML = `<div class="card" style="grid-column: 1 / -1; text-align:center; padding:36px;">🔍 No matching foods or drinks found. Try clearing your search or filters.</div>`;
      return;
    }

    grid.innerHTML = items.map((item) => {
      const safe = isProduceSafe(item);
      const cm = catMeta[item.category] || catMeta.vegetable;
      const unitLabel = item.unit === '100ml' ? 'per 100ml' : 'per 100g';
      const pBar = Math.min(100, Math.round((item.protein / 32) * 100));
      const cBar = Math.min(100, Math.round((item.carbs / 45) * 100));
      const fBar = Math.min(100, Math.round((item.fat / 65) * 100));

      return `
        <article class="ng-card cat-${item.category} ${safe ? '' : 'allergy-alert'}">
          <div class="ng-banner">
            <div class="ng-banner-left">
              <div class="ng-emoji-box" aria-hidden="true">${item.emoji}</div>
              <div class="ng-title-block">
                <h3>${escapeHTML(item.name)}</h3>
                <div class="ng-badges-row">
                  <span class="badge ${cm.badge}">${cm.label}</span>
                  ${safe
                    ? '<span class="badge badge-healthy">🛡️ Safe</span>'
                    : '<span class="badge badge-danger">⚠️ Allergy</span>'}
                </div>
              </div>
            </div>
            <div class="ng-kcal-pill">
              <strong>🔥 ${item.calories}</strong>
              <small>kcal · ${unitLabel}</small>
            </div>
          </div>

          <div class="ng-body">
            <div class="ng-macro-meters">
              <div class="ng-meter">
                <div class="ng-meter-head"><span>💪 Protein</span><b>${item.protein}g</b></div>
                <div class="ng-meter-track"><div class="ng-meter-fill fill-protein" style="width:${Math.max(4, pBar)}%"></div></div>
              </div>
              <div class="ng-meter">
                <div class="ng-meter-head"><span>🌾 Carbs</span><b>${item.carbs}g</b></div>
                <div class="ng-meter-track"><div class="ng-meter-fill fill-carbs" style="width:${Math.max(4, cBar)}%"></div></div>
              </div>
              <div class="ng-meter">
                <div class="ng-meter-head"><span>🥑 Fat</span><b>${item.fat}g</b></div>
                <div class="ng-meter-track"><div class="ng-meter-fill fill-fat" style="width:${Math.max(4, fBar)}%"></div></div>
              </div>
            </div>

            <div class="ng-micro-pills">
              <span class="ng-micro-pill">🌿 Fiber: <strong>${item.fiber}g</strong></span>
              <span class="ng-micro-pill">🍯 Sugar: <strong>${item.sugar}g</strong></span>
            </div>

            <div class="ng-vitamins">✨ ${escapeHTML(item.vitamins)}</div>
            <p class="ng-benefit">💚 ${escapeHTML(item.benefit)}</p>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderExercisesPanel(exercises) {
    const goalNames = {
      lose: 'Weight Loss & Fat Burn',
      maintain: 'Healthy Maintenance',
      build: 'Lean Muscle & Strength',
      wellness: 'Heart & Longevity Wellness'
    };
    const catLabels = {
      cardio: '❤️‍🔥 Cardio',
      strength: '💪 Strength',
      mobility: '🧘 Mobility'
    };
    $('#exercise-subtitle').textContent = `Suggested sets, reps & duration for ${goalNames[state.profile.goal] || 'Wellness'}`;

    const container = $('#exercise-list');
    container.innerHTML = exercises.map((ex) => {
      const doneCount = Math.min(ex.sets, Number(state.currentDay.exerciseSets[ex.id]) || 0);
      const isComplete = doneCount >= ex.sets;

      const setButtons = Array.from({ length: ex.sets }, (_, idx) => {
        const setNum = idx + 1;
        const done = setNum <= doneCount;
        return `<button type="button" class="set-btn ${done ? 'done' : ''}" data-ex-id="${ex.id}" data-set-num="${setNum}" title="Toggle Set ${setNum}">${done ? '✓' : setNum}</button>`;
      }).join('');

      return `
        <article class="exercise-card ex-cat-${ex.category} ${isComplete ? 'completed' : ''}">
          <div class="exercise-gif-stage" data-demo-ex-id="${ex.id}" role="button" tabindex="0" title="Click to enlarge ${escapeHTML(ex.name)} visual demo">
            <img src="${ex.gif}" alt="${escapeHTML(ex.name)} animated movement demo" class="exercise-gif-img" loading="lazy" />
            <div class="gif-overlay-top">
              <div class="ng-badges-row">
                <span class="gif-live-pill">${catLabels[ex.category] || '🏋️ Workout'}</span>
                <span class="badge ${ex.difficulty === 'Beginner' ? 'badge-healthy' : 'badge-warn'}">${ex.difficulty}</span>
              </div>
              <span class="gif-live-pill">🔥 ~${ex.kcalPerSession} kcal</span>
            </div>
            <span class="gif-zoom-hint">🔍 View Demo</span>
          </div>

          <div class="exercise-banner">
            <div class="exercise-head-left">
              <div class="ex-emoji-medallion" aria-hidden="true">${ex.emoji || '🏋️'}</div>
              <div>
                <h3>${escapeHTML(ex.name)}</h3>
                <span class="muted small">🎯 ${escapeHTML(ex.muscles)}</span>
              </div>
            </div>
          </div>

          <div class="exercise-body">
            <div class="ex-telemetry-strip">
              <div class="ex-tel-cell"><b>🔁 ${ex.sets} ${ex.sets === 1 ? 'Set' : 'Sets'}</b><span>Volume</span></div>
              <div class="ex-tel-cell"><b>🎯 ${escapeHTML(ex.repsOrHold)}</b><span>Target</span></div>
              <div class="ex-tel-cell"><b>⏱ ${ex.durationMin} min</b><span>${ex.restSec > 0 ? `${ex.restSec}s rest` : 'Continuous'}</span></div>
            </div>

            <p class="exercise-tip" style="margin-bottom:2px;">💡 ${escapeHTML(ex.tip)}</p>

            <div class="exercise-footer">
              <div class="set-tracker">
                <span class="set-label">Sets:</span>
                ${setButtons}
              </div>
              <div class="meal-actions">
                <button type="button" class="btn btn-primary btn-sm" data-timer-sec="${ex.timerSec}" data-timer-label="${escapeHTML(ex.name)}">
                  ▶ ${formatMMSS(ex.timerSec)}
                </button>
                ${ex.restSec > 0 ? `<button type="button" class="btn btn-outline btn-sm" data-timer-sec="${ex.restSec}" data-timer-label="Rest — ${escapeHTML(ex.name)}">😮‍💨 ${ex.restSec}s</button>` : ''}
              </div>
            </div>
          </div>
        </article>
      `;
    }).join('');

    const wp = computeWorkoutProgress(exercises);
    $('#w-sets-done').textContent = `${wp.doneSets} / ${wp.totalSets}`;
    $('#w-time-done').textContent = `${wp.doneMin} min`;
    $('#w-kcal-burned').textContent = `${wp.burnedKcal} kcal`;
  }

  function renderHistoryPanel() {
    const sortedDates = Object.keys(state.logsByDate).sort();
    const tbody = $('#history-tbody');

    if (sortedDates.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center; padding: 34px 16px; color: var(--text-muted);">
            No saved dates yet. Click <strong>Save Day</strong> in the top bar, <strong>Load 7-Day Sample Data</strong>, or upload a saved <strong>JSON</strong> file above.
          </td>
        </tr>
      `;
    } else {
      // Newest first in table
      tbody.innerHTML = [...sortedDates].reverse().map((dateISO) => {
        const log = state.logsByDate[dateISO];
        const snap = log.profileSnapshot || {};
        const met = log.metrics || {};
        const isCurrent = dateISO === state.activeDate;
        const dietLabel = DIET_TYPES.find((d) => d.id === snap.diet)?.label || snap.diet || 'Balanced';
        const algCount = (snap.allergies?.length || 0);

        return `
          <tr class="${isCurrent ? 'active-date-row' : ''}">
            <td>
              <strong>${formatDateNice(dateISO)}</strong>
              ${log.notes ? `<div class="muted small" style="max-width:210px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHTML(log.notes)}">📝 ${escapeHTML(log.notes)}</div>` : ''}
            </td>
            <td>
              <strong>${formatWeightDisplay(snap.weightKg || 70)}</strong>
              <div class="muted small">BMI ${(met.bmi || 0).toFixed(1)} (${met.bmiLabel || '—'})</div>
            </td>
            <td>
              <div>${escapeHTML(dietLabel)}</div>
              <div class="muted small">${algCount > 0 ? `🛡️ ${algCount} allergy filter(s)` : 'No allergies'}</div>
            </td>
            <td>
              <strong>${(met.caloriesEaten || 0).toLocaleString()}</strong> / ${(met.targetCalories || 0).toLocaleString()} kcal
            </td>
            <td><strong>${formatMoney(met.dailyCostUSD || 0, snap.currency || state.profile.currency)}</strong></td>
            <td>
              <strong>${met.workoutMinutes || 0} min</strong>
              <div class="muted small">${met.workoutSetsDone || 0} sets · ${met.workoutKcalBurned || 0} kcal</div>
            </td>
            <td>
              <div class="table-actions">
                <button type="button" class="btn btn-secondary btn-sm" data-open-date="${dateISO}">Open</button>
                <button type="button" class="btn btn-danger-ghost btn-sm" data-delete-date="${dateISO}" title="Delete log">✕</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }

    renderWeightChart(sortedDates);
    renderCostExerciseChart(sortedDates);
  }

  function renderWeightChart(sortedDates) {
    const container = $('#chart-weight');
    const unitLabel = state.profile.unitSystem === 'imperial' ? 'lb' : 'kg';
    $('#chart-weight-unit').textContent = unitLabel;

    if (sortedDates.length < 2) {
      container.innerHTML = `<div class="chart-empty">Save at least <strong>2 dates</strong> (or load sample data) to visualize your weight trend over time.</div>`;
      return;
    }

    const recent = sortedDates.slice(-14);
    const points = recent.map((d) => {
      const kg = state.logsByDate[d]?.profileSnapshot?.weightKg || 70;
      const val = state.profile.unitSystem === 'imperial' ? Math.round(kg * 2.20462 * 10) / 10 : kg;
      return { date: d, label: d.slice(5), val };
    });

    const W = 500, H = 200, padL = 44, padR = 20, padT = 20, padB = 34;
    const vals = points.map((p) => p.val);
    let minV = Math.min(...vals);
    let maxV = Math.max(...vals);
    if (maxV - minV < 1) { minV -= 1; maxV += 1; }
    else { const m = (maxV - minV) * 0.18; minV -= m; maxV += m; }

    const xOf = (i) => padL + (i / (points.length - 1)) * (W - padL - padR);
    const yOf = (v) => padT + (1 - (v - minV) / (maxV - minV)) * (H - padT - padB);

    const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.val).toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L ${xOf(points.length - 1).toFixed(1)} ${H - padB} L ${xOf(0).toFixed(1)} ${H - padB} Z`;

    const gridLines = [0, 0.5, 1].map((t) => {
      const y = padT + t * (H - padT - padB);
      const val = (maxV - t * (maxV - minV)).toFixed(1);
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--border-color)" stroke-dasharray="3 3"/>
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--text-muted)">${val}</text>
      `;
    }).join('');

    const dots = points.map((p, i) => `
      <circle cx="${xOf(i).toFixed(1)}" cy="${yOf(p.val).toFixed(1)}" r="4.5" fill="var(--brand-primary)" stroke="var(--bg-surface)" stroke-width="2">
        <title>${p.date}: ${p.val} ${unitLabel}</title>
      </circle>
      <text x="${xOf(i).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" fill="var(--text-muted)">${p.label}</text>
    `).join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%; height:auto;">
        <defs>
          <linearGradient id="weightAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--brand-primary)" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="var(--brand-primary)" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        ${gridLines}
        <path d="${areaPath}" fill="url(#weightAreaGrad)"/>
        <path d="${linePath}" fill="none" stroke="var(--brand-primary)" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
        ${dots}
      </svg>
    `;
  }

  function renderCostExerciseChart(sortedDates) {
    const container = $('#chart-cost-exercise');
    if (sortedDates.length === 0) {
      container.innerHTML = `<div class="chart-empty">Your saved daily meal cost and workout duration bars will appear here.</div>`;
      return;
    }

    const recent = sortedDates.slice(-10);
    const curr = CURRENCIES[state.profile.currency] || CURRENCIES.USD;
    const rows = recent.map((d) => {
      const met = state.logsByDate[d]?.metrics || {};
      return {
        date: d,
        label: d.slice(5),
        cost: (met.dailyCostUSD || 0) * curr.rate,
        mins: met.workoutMinutes || 0
      };
    });

    const W = 500, H = 200, padL = 24, padR = 20, padT = 24, padB = 34;
    const maxCost = Math.max(1, ...rows.map((r) => r.cost));
    const maxMins = Math.max(10, ...rows.map((r) => r.mins));
    const slotW = (W - padL - padR) / rows.length;
    const barW = Math.min(18, slotW * 0.34);

    const bars = rows.map((r, i) => {
      const cx = padL + i * slotW + slotW / 2;
      const hCost = (r.cost / maxCost) * (H - padT - padB);
      const hMins = (r.mins / maxMins) * (H - padT - padB);
      const yCost = H - padB - hCost;
      const yMins = H - padB - hMins;

      return `
        <rect x="${(cx - barW - 2).toFixed(1)}" y="${yCost.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, hCost).toFixed(1)}" rx="4" fill="#d97706" opacity="0.88">
          <title>${r.date} Cost: ${curr.symbol}${r.cost.toFixed(curr.rate >= 40 ? 0 : 2)}</title>
        </rect>
        <rect x="${(cx + 2).toFixed(1)}" y="${yMins.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, hMins).toFixed(1)}" rx="4" fill="var(--brand-primary)">
          <title>${r.date} Exercise: ${r.mins} min</title>
        </rect>
        <text x="${cx.toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" fill="var(--text-muted)">${r.label}</text>
      `;
    }).join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%; height:auto;">
        <g font-size="10" fill="var(--text-muted)">
          <rect x="${padL}" y="5" width="10" height="10" rx="2" fill="#d97706"/>
          <text x="${padL + 15}" y="14">Meal Cost (${curr.symbol})</text>
          <rect x="${padL + 115}" y="5" width="10" height="10" rx="2" fill="var(--brand-primary)"/>
          <text x="${padL + 130}" y="14">Exercise (min)</text>
        </g>
        <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--border-color)"/>
        ${bars}
      </svg>
    `;
  }

  // =========================================================================
  // Form & UI Population Helpers
  // =========================================================================
  function populateStaticOptions() {
    $('#input-diet').innerHTML = DIET_TYPES.map((d) => `<option value="${d.id}">${d.label}</option>`).join('');
    $('#input-currency').innerHTML = Object.entries(CURRENCIES)
      .map(([code, info]) => `<option value="${code}">${info.label}</option>`)
      .join('');

    $('#allergen-chips').innerHTML = ALLERGENS.map((a) => `
      <button type="button" class="allergen-chip" data-allergen="${a.id}" aria-pressed="false">
        <span>${a.icon}</span> ${a.label}
      </button>
    `).join('');
  }

  function syncProfileInputsFromState() {
    const p = state.profile;
    $('#input-name').value = p.name || '';
    $('#input-gender').value = p.gender;
    $('#input-age').value = p.age;
    $('#input-activity').value = p.activity;
    $('#input-goal').value = p.goal;
    $('#input-diet').value = p.diet;
    $('#input-budget').value = p.budget;
    $('#input-currency').value = p.currency;
    $('#input-plan-duration').value = p.planDuration || 'monthly';
    $('#input-custom-allergy').value = p.customAllergies || '';

    // Metric & Imperial inputs
    $('#input-weight-kg').value = Math.round(p.weightKg * 10) / 10;
    $('#input-weight-lb').value = Math.round(p.weightKg * 2.20462);
    $('#input-height-cm').value = Math.round(p.heightCm);
    const totalInches = Math.round(p.heightCm / 2.54);
    $('#input-height-ft').value = Math.floor(totalInches / 12);
    $('#input-height-in').value = totalInches % 12;

    // Unit toggle visibility
    const isImperial = p.unitSystem === 'imperial';
    $$('.unit-btn').forEach((b) => b.classList.toggle('active', b.dataset.unit === p.unitSystem));
    $('#weight-metric-group').classList.toggle('hidden', isImperial);
    $('#weight-imperial-group').classList.toggle('hidden', !isImperial);
    $('#height-metric-group').classList.toggle('hidden', isImperial);
    $('#height-imperial-group').classList.toggle('hidden', !isImperial);

    // Allergen chips
    const selectedSet = new Set(p.allergies || []);
    $$('.allergen-chip').forEach((chip) => {
      const active = selectedSet.has(chip.dataset.allergen);
      chip.classList.toggle('selected', active);
      chip.setAttribute('aria-pressed', String(active));
    });
  }

  function readProfileInputsIntoState(regenerateMeals = false) {
    const p = state.profile;
    p.name = $('#input-name').value.trim();
    p.gender = $('#input-gender').value;
    p.age = Math.max(12, Math.min(110, Number($('#input-age').value) || 28));
    p.activity = $('#input-activity').value;
    p.goal = $('#input-goal').value;
    p.diet = $('#input-diet').value;
    p.budget = $('#input-budget').value;
    p.currency = $('#input-currency').value;
    p.planDuration = $('#input-plan-duration').value || 'monthly';
    p.customAllergies = $('#input-custom-allergy').value;

    if (p.unitSystem === 'metric') {
      p.weightKg = Math.max(25, Math.min(300, Number($('#input-weight-kg').value) || 70));
      p.heightCm = Math.max(100, Math.min(240, Number($('#input-height-cm').value) || 175));
    } else {
      const lb = Math.max(55, Math.min(660, Number($('#input-weight-lb').value) || 154));
      const ft = Math.max(3, Math.min(8, Number($('#input-height-ft').value) || 5));
      const inches = Math.max(0, Math.min(11, Number($('#input-height-in').value) || 9));
      p.weightKg = Math.round((lb / 2.20462) * 10) / 10;
      p.heightCm = Math.round((ft * 12 + inches) * 2.54);
    }

    state.currentDay.notes = $('#input-notes').value;
    if (regenerateMeals) {
      generateMealPlan(false);
    }
    saveToStorage();
    renderAll();
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    $$('.tab-btn').forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    $$('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `panel-${tabName}`);
    });
  }

  function openExerciseDemoModal(exId) {
    const ex = EXERCISES.find((item) => item.id === exId);
    if (!ex) return;
    state.demoExerciseId = ex.id;
    $('#demo-modal-title').textContent = `${ex.emoji || '🏋️'} ${ex.name}`;
    $('#demo-modal-body').innerHTML = `
      <img src="${ex.gif}" alt="${escapeHTML(ex.name)} visual demo" class="demo-modal-gif" />
      <div class="ex-telemetry-strip" style="margin-bottom:12px;">
        <div class="ex-tel-cell"><b>🔁 ${ex.sets} ${ex.sets === 1 ? 'Set' : 'Sets'}</b><span>Volume</span></div>
        <div class="ex-tel-cell"><b>🎯 ${escapeHTML(ex.repsOrHold)}</b><span>Target</span></div>
        <div class="ex-tel-cell"><b>⏱ ${ex.durationMin} min</b><span>${ex.restSec > 0 ? `${ex.restSec}s rest` : 'Continuous'}</span></div>
      </div>
      <p style="margin-bottom:8px;"><strong>🎯 Target Muscles:</strong> ${escapeHTML(ex.muscles)} · <strong>🔥 Est. Burn:</strong> ~${ex.kcalPerSession} kcal</p>
      <p><strong>💡 Form Cue:</strong> ${escapeHTML(ex.tip)}</p>
    `;
    $('#exercise-demo-modal').classList.remove('hidden');
  }

  function showToast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    $('#toast-container').appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = 'all 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3000);
  }

  function capitalize(str) {
    return str ? str.charAt(0).toUpperCase() + str.slice(1) : '';
  }

  function escapeHTML(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // =========================================================================
  // Event Binding
  // =========================================================================
  function bindEvents() {
    // Tabs
    $$('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    $('#btn-goto-meals').addEventListener('click', () => {
      readProfileInputsIntoState(true);
      switchTab('meals');
    });
    $('#btn-goto-deals').addEventListener('click', () => {
      readProfileInputsIntoState(true);
      switchTab('deals');
    });

    // Multi-Horizon Meal Deals events
    const setDealHorizon = (horizon) => {
      if (!DEAL_HORIZONS[horizon]) return;
      state.profile.planDuration = horizon;
      state.dealSubcycleIdx = 0;
      $('#input-plan-duration').value = horizon;
      saveToStorage();
      renderAll();
    };

    $('#deal-horizon-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-horizon]');
      if (btn) setDealHorizon(btn.dataset.horizon);
    });

    $('#deal-compare-grid').addEventListener('click', (e) => {
      const card = e.target.closest('[data-select-horizon]');
      if (card) setDealHorizon(card.dataset.selectHorizon);
    });
    $('#deal-compare-grid').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const card = e.target.closest('[data-select-horizon]');
      if (card) {
        e.preventDefault();
        setDealHorizon(card.dataset.selectHorizon);
      }
    });

    $('#deal-subcycle-pills').addEventListener('click', (e) => {
      const pill = e.target.closest('[data-subcycle-idx]');
      if (!pill) return;
      state.dealSubcycleIdx = Number(pill.dataset.subcycleIdx) || 0;
      renderAll();
    });

    $('#deal-schedule-grid').addEventListener('click', (e) => {
      const applyBtn = e.target.closest('[data-apply-deal-day]');
      if (!applyBtn) return;
      const dayIdx = Number(applyBtn.dataset.applyDealDay) || 0;
      const dayPlan = buildRotatingDealDay(dayIdx, state.profile);
      state.currentDay.meals = { ...dayPlan.mealsBySlot };
      state.currentDay.eaten = {};
      renderAll();
      switchTab('meals');
      showToast(`Loaded Deal Day ${dayIdx + 1} meals into ${formatDateNice(state.activeDate)}!`);
    });

    $('#btn-schedule-deal').addEventListener('click', scheduleDealIntoDateTrace);
    $('#btn-export-deal-json').addEventListener('click', exportJSON);

    // Vitals & Blood Condition Calculator events
    $('#vitals-form').addEventListener('input', readVitalsInputsIntoState);
    $('#btn-reset-vitals').addEventListener('click', () => {
      state.vitals = { ...DEFAULT_VITALS };
      syncVitalsInputsFromState();
      saveToStorage();
      renderCheckupPanel(computeMetrics());
      showToast('Reset blood & vital inputs to healthy baseline values.');
    });
    $('#btn-save-vitals-day').addEventListener('click', () => saveCurrentDateLog(false));
    $('#btn-export-vitals-json').addEventListener('click', exportJSON);

    // Veg, Fruits & Nuts Nutrition Guide controls
    $('#nutrition-category-pills').addEventListener('click', (e) => {
      const pill = e.target.closest('[data-ng-cat]');
      if (!pill) return;
      state.nutritionCategory = pill.dataset.ngCat;
      $$('#nutrition-category-pills .pill-btn').forEach((p) => p.classList.toggle('active', p === pill));
      renderNutritionGuidePanel();
    });
    $('#input-ng-search').addEventListener('input', (e) => {
      state.nutritionSearch = e.target.value;
      renderNutritionGuidePanel();
    });
    $('#select-ng-sort').addEventListener('change', (e) => {
      state.nutritionSort = e.target.value;
      renderNutritionGuidePanel();
    });
    $('#check-ng-safe-only').addEventListener('change', (e) => {
      state.nutritionSafeOnly = e.target.checked;
      renderNutritionGuidePanel();
    });

    // Date navigation
    $('#active-date').addEventListener('change', (e) => {
      if (e.target.value) loadDateIntoWorkspace(e.target.value);
    });
    $('#btn-prev-date').addEventListener('click', () => loadDateIntoWorkspace(shiftDateISO(state.activeDate, -1)));
    $('#btn-next-date').addEventListener('click', () => loadDateIntoWorkspace(shiftDateISO(state.activeDate, 1)));

    // Save Day
    $('#btn-save-day').addEventListener('click', () => saveCurrentDateLog(false));
    $('#btn-save-workout-day').addEventListener('click', () => saveCurrentDateLog(false));

    // Theme toggle
    $('#btn-theme-toggle').addEventListener('click', () => {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      if (isDark) {
        document.documentElement.removeAttribute('data-theme');
        localStorage.setItem(THEME_KEY, 'light');
        $('#btn-theme-toggle').textContent = '🌙';
      } else {
        document.documentElement.setAttribute('data-theme', 'dark');
        localStorage.setItem(THEME_KEY, 'dark');
        $('#btn-theme-toggle').textContent = '☀️';
      }
    });

    // Unit toggle
    $$('.unit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextUnit = btn.dataset.unit;
        if (nextUnit === state.profile.unitSystem) return;
        readProfileInputsIntoState(false);
        state.profile.unitSystem = nextUnit;
        syncProfileInputsFromState();
        saveToStorage();
        renderAll();
      });
    });

    // Profile live updates
    $('#profile-form').addEventListener('input', (e) => {
      const id = e.target.id;
      const shouldRegen = id === 'input-diet' || id === 'input-budget' || id === 'input-custom-allergy';
      readProfileInputsIntoState(shouldRegen);
    });
    $('#profile-form').addEventListener('change', (e) => {
      const id = e.target.id;
      const shouldRegen = id === 'input-diet' || id === 'input-budget' || id === 'input-custom-allergy' || id === 'input-goal';
      readProfileInputsIntoState(shouldRegen);
    });

    $('#btn-generate-plan').addEventListener('click', () => {
      readProfileInputsIntoState(true);
      generateMealPlan(true);
      renderAll();
      showToast('Updated your personalized diet & exercise plan!');
    });

    // Allergen chips toggle
    $('#allergen-chips').addEventListener('click', (e) => {
      const chip = e.target.closest('.allergen-chip');
      if (!chip) return;
      const id = chip.dataset.allergen;
      const set = new Set(state.profile.allergies);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      state.profile.allergies = Array.from(set);
      syncProfileInputsFromState();
      generateMealPlan(false);
      saveToStorage();
      renderAll();
    });

    // Meal carousel navigation (smooth GPU slide without rebuilding DOM)
    const goToMealSlide = (idx) => {
      const total = SLOTS.length;
      state.activeMealSlide = ((idx % total) + total) % total;
      const track = $('#meal-list');
      track.style.transform = `translateX(-${state.activeMealSlide * 100}%)`;
      $('#meal-slide-counter').textContent = `${state.activeMealSlide + 1} / ${total}`;

      $$('#meal-list .meal-card').forEach((card, i) => {
        card.classList.toggle('is-active', i === state.activeMealSlide);
      });
      $$('#meal-timeline-nav .timeline-pill').forEach((pill, i) => {
        const active = i === state.activeMealSlide;
        pill.classList.toggle('active', active);
        pill.setAttribute('aria-selected', String(active));
      });
      $$('#meal-carousel-dots .carousel-dot').forEach((dot, i) => {
        dot.classList.toggle('active', i === state.activeMealSlide);
      });
    };

    $('#btn-meal-prev').addEventListener('click', () => goToMealSlide(state.activeMealSlide - 1));
    $('#btn-meal-next').addEventListener('click', () => goToMealSlide(state.activeMealSlide + 1));

    $('#meal-timeline-nav').addEventListener('click', (e) => {
      const pill = e.target.closest('[data-meal-slide]');
      if (pill) goToMealSlide(Number(pill.dataset.mealSlide));
    });

    $('#meal-carousel-dots').addEventListener('click', (e) => {
      const dot = e.target.closest('[data-meal-slide]');
      if (dot) goToMealSlide(Number(dot.dataset.mealSlide));
    });

    // Touch swipe support on sliding meal showcase
    let swipeStartX = null;
    const mealStage = $('#meal-list');
    mealStage.addEventListener('touchstart', (e) => {
      swipeStartX = e.touches?.[0]?.clientX ?? null;
    }, { passive: true });
    mealStage.addEventListener('touchend', (e) => {
      if (swipeStartX === null) return;
      const endX = e.changedTouches?.[0]?.clientX ?? swipeStartX;
      const dx = endX - swipeStartX;
      swipeStartX = null;
      if (Math.abs(dx) > 45) {
        goToMealSlide(state.activeMealSlide + (dx < 0 ? 1 : -1));
      }
    }, { passive: true });

    // Meal actions (swap, mark eaten & next meal button)
    $('#meal-list').addEventListener('click', (e) => {
      const swapBtn = e.target.closest('[data-swap-slot]');
      if (swapBtn) {
        swapSingleMeal(swapBtn.dataset.swapSlot);
        return;
      }
      const eatenBtn = e.target.closest('[data-eaten-slot]');
      if (eatenBtn) {
        const slotKey = eatenBtn.dataset.eatenSlot;
        state.currentDay.eaten[slotKey] = !state.currentDay.eaten[slotKey];
        renderAll();
        return;
      }
      const nextBtn = e.target.closest('[data-next-meal]');
      if (nextBtn) {
        goToMealSlide(state.activeMealSlide + 1);
      }
    });

    $('#btn-shuffle-meals').addEventListener('click', () => {
      generateMealPlan(true);
      state.currentDay.eaten = {};
      renderAll();
      showToast('Generated fresh allergy-safe meal suggestions!');
    });

    $('#btn-mark-all-eaten').addEventListener('click', () => {
      const allDone = SLOTS.every((s) => state.currentDay.eaten[s.key]);
      SLOTS.forEach((s) => { state.currentDay.eaten[s.key] = !allDone; });
      renderAll();
      showToast(allDone ? 'Cleared eaten checkmarks.' : 'Marked all meals eaten for today!');
    });

    // Exercise focus pills
    $('#exercise-filter-pills').addEventListener('click', (e) => {
      const pill = e.target.closest('.pill-btn');
      if (!pill) return;
      state.exerciseFocus = pill.dataset.focus;
      $$('#exercise-filter-pills .pill-btn').forEach((p) => p.classList.toggle('active', p === pill));
      renderAll();
    });

    // Exercise set tracking & timer quick-load
    $('#exercise-list').addEventListener('click', (e) => {
      const setBtn = e.target.closest('.set-btn');
      if (setBtn) {
        const exId = setBtn.dataset.exId;
        const setNum = Number(setBtn.dataset.setNum);
        const current = Number(state.currentDay.exerciseSets[exId]) || 0;
        state.currentDay.exerciseSets[exId] = current === setNum ? setNum - 1 : setNum;
        renderAll();
        return;
      }

      const timerBtn = e.target.closest('[data-timer-sec]');
      if (timerBtn) {
        const sec = Number(timerBtn.dataset.timerSec) || 45;
        const lbl = timerBtn.dataset.timerLabel || 'Exercise Timer';
        setTimerDuration(sec, lbl);
        startTimer();
        return;
      }

      const demoStage = e.target.closest('[data-demo-ex-id]');
      if (demoStage) {
        openExerciseDemoModal(demoStage.dataset.demoExId);
      }
    });

    $('#exercise-list').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const demoStage = e.target.closest('[data-demo-ex-id]');
      if (demoStage) {
        e.preventDefault();
        openExerciseDemoModal(demoStage.dataset.demoExId);
      }
    });

    const closeDemoModal = () => {
      state.demoExerciseId = null;
      $('#exercise-demo-modal').classList.add('hidden');
    };
    $('#btn-close-demo-modal').addEventListener('click', closeDemoModal);
    $('#btn-demo-close').addEventListener('click', closeDemoModal);
    $('#btn-demo-start-timer').addEventListener('click', () => {
      const ex = EXERCISES.find((item) => item.id === state.demoExerciseId);
      if (ex) {
        setTimerDuration(ex.timerSec, ex.name);
        startTimer();
      }
      closeDemoModal();
    });

    // Timer controls
    $$('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        setTimerDuration(Number(btn.dataset.sec), btn.textContent);
      });
    });
    $('#btn-timer-start').addEventListener('click', startTimer);
    $('#btn-timer-pause').addEventListener('click', stopTimer);
    $('#btn-timer-reset').addEventListener('click', () => setTimerDuration(state.timer.totalSec, state.timer.label));

    // History table actions
    $('#history-tbody').addEventListener('click', (e) => {
      const openBtn = e.target.closest('[data-open-date]');
      if (openBtn) {
        loadDateIntoWorkspace(openBtn.dataset.openDate);
        switchTab('meals');
        showToast(`Loaded date log: ${formatDateNice(openBtn.dataset.openDate)}`);
        return;
      }
      const delBtn = e.target.closest('[data-delete-date]');
      if (delBtn) {
        const dt = delBtn.dataset.deleteDate;
        delete state.logsByDate[dt];
        saveToStorage();
        renderAll();
        showToast(`Removed log for ${formatDateNice(dt)}`);
      }
    });

    $('#btn-load-demo').addEventListener('click', loadSampleSevenDayData);
    $('#btn-clear-history').addEventListener('click', () => {
      if (Object.keys(state.logsByDate).length === 0) return;
      if (window.confirm('Clear all saved date logs from this browser? (Tip: Export JSON first to keep a backup.)')) {
        state.logsByDate = {};
        saveToStorage();
        renderAll();
        showToast('Cleared all saved date logs.');
      }
    });

    // JSON Export & Import
    $('#btn-export-json').addEventListener('click', exportJSON);
    $('#btn-export-json-2').addEventListener('click', exportJSON);

    const triggerFileInput = () => {
      $('#json-file-input').value = '';
      $('#json-file-input').click();
    };
    $('#btn-import-trigger').addEventListener('click', triggerFileInput);
    $('#btn-browse-json').addEventListener('click', (e) => {
      e.stopPropagation();
      triggerFileInput();
    });

    const dropzone = $('#json-dropzone');
    dropzone.addEventListener('click', triggerFileInput);
    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerFileInput();
      }
    });
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer.files?.[0]) handleJSONFileSelected(e.dataTransfer.files[0]);
    });

    $('#json-file-input').addEventListener('change', (e) => {
      if (e.target.files?.[0]) handleJSONFileSelected(e.target.files[0]);
    });

    // Import Modal actions
    const closeModal = () => {
      state.pendingImport = null;
      $('#import-modal').classList.add('hidden');
    };
    $('#btn-close-modal').addEventListener('click', closeModal);
    $('#btn-import-cancel').addEventListener('click', closeModal);
    $('#btn-import-merge').addEventListener('click', () => applyPendingImport('merge'));
    $('#btn-import-replace').addEventListener('click', () => applyPendingImport('replace'));
  }

  // =========================================================================
  // Boot
  // =========================================================================
  function init() {
    populateStaticOptions();
    loadFromStorage();
    syncProfileInputsFromState();
    syncVitalsInputsFromState();
    bindEvents();
    loadDateIntoWorkspace(todayISO());
  }

  document.addEventListener('DOMContentLoaded', init);
})();

