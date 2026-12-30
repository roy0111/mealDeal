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

  // Application State
  const state = {
    activeDate: todayISO(),
    activeTab: 'profile',
    exerciseFocus: 'recommended',
    dealSubcycleIdx: 0,
    nutritionCategory: 'all',
    nutritionSearch: '',
    nutritionSort: 'default',
    nutritionSafeOnly: false,
    profile: { ...DEFAULT_PROFILE },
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
        state.pendingImport = { profile: data.profile || null, logsByDate: logs };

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
    const { profile, logsByDate } = state.pendingImport;

    if (mode === 'replace') {
      state.profile = { ...DEFAULT_PROFILE, ...(profile || {}) };
      state.logsByDate = { ...logsByDate };
    } else {
      if (profile) {
        state.profile = { ...state.profile, ...profile };
      }
      state.logsByDate = { ...state.logsByDate, ...logsByDate };
    }

    state.pendingImport = null;
    $('#import-modal').classList.add('hidden');
    saveToStorage();
    syncProfileInputsFromState();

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

    // Meal cards (lush tinted banner + unified macro ribbon + floating emoji medallion)
    const container = $('#meal-list');
    container.innerHTML = activeMeals.map(({ slot, meal }) => {
      const isEaten = Boolean(state.currentDay.eaten[slot.key]);
      const allergenFreeBadge = meal.allergens.length === 0
        ? '<span class="badge badge-healthy">🛡️ Allergen Free</span>'
        : '';

      return `
        <article class="meal-card ${isEaten ? 'eaten' : ''}" data-slot="${slot.key}">
          <div class="meal-banner">
            <div class="meal-head-left">
              <div class="meal-emoji-medallion" aria-hidden="true">${meal.emoji}</div>
              <div>
                <div class="meal-slot-row">
                  <span class="meal-slot-tag">${slot.label}</span>
                  <span class="meal-prep-tag">⏱ ${meal.prepMin}m</span>
                  ${allergenFreeBadge}
                </div>
                <h3 class="meal-title">${escapeHTML(meal.name)}</h3>
              </div>
            </div>
            <div class="meal-price-stack">
              <div class="meal-cost-pill">${formatMoney(meal.costUSD)}</div>
              <span class="meal-kcal-chip">🔥 ${meal.calories} kcal</span>
            </div>
          </div>

          <div class="meal-body">
            <div class="macro-ribbon">
              <div class="macro-ribbon-cell"><b class="c-protein">💪 ${meal.protein}g</b><span>Protein</span></div>
              <div class="macro-ribbon-cell"><b class="c-carbs">🌾 ${meal.carbs}g</b><span>Carbs</span></div>
              <div class="macro-ribbon-cell"><b class="c-fat">🥑 ${meal.fat}g</b><span>Fat</span></div>
              <div class="macro-ribbon-cell"><b class="c-fiber">🌿 ${meal.fiber || 5}g</b><span>Fiber</span></div>
            </div>

            <div class="vitamin-strip">
              <span>✨</span>
              <span>${escapeHTML(meal.vitamins || 'Vit C, Potassium, Iron')}</span>
            </div>

            <div class="meal-ingredients">
              ${meal.ingredients.map((ing) => `<span class="ing-tag">🥗 ${escapeHTML(ing)}</span>`).join('')}
            </div>

            <p class="meal-benefit">💚 ${escapeHTML(meal.benefit)}</p>

            <div class="meal-bottom">
              <button type="button" class="btn btn-outline btn-sm" data-swap-slot="${slot.key}">↻ Swap Meal</button>
              <button type="button" class="eaten-toggle ${isEaten ? 'checked' : ''}" data-eaten-slot="${slot.key}">
                ${isEaten ? '✅ Eaten' : '🍽️ Mark Eaten'}
              </button>
            </div>
          </div>
        </article>
      `;
    }).join('');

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
          <div class="exercise-banner">
            <div class="exercise-head-left">
              <div class="ex-emoji-medallion" aria-hidden="true">${ex.emoji || '🏋️'}</div>
              <div>
                <div class="ng-badges-row" style="margin-bottom:4px;">
                  <span class="badge badge-accent">${catLabels[ex.category] || '🏋️ Workout'}</span>
                  <span class="badge ${ex.difficulty === 'Beginner' ? 'badge-healthy' : 'badge-warn'}">${ex.difficulty}</span>
                </div>
                <h3>${escapeHTML(ex.name)}</h3>
                <span class="muted small">🎯 ${escapeHTML(ex.muscles)}</span>
              </div>
            </div>
            <div class="ng-kcal-pill">
              <strong>🔥 ${ex.kcalPerSession}</strong>
              <small>est. kcal</small>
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

    // Meal actions (swap & mark eaten)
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
      }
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
    bindEvents();
    loadDateIntoWorkspace(todayISO());
  }

  document.addEventListener('DOMContentLoaded', init);
})();

