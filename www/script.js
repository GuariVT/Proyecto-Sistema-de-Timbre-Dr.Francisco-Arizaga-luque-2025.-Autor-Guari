// ====================================================================
// script.js - VERSIÓN MEJORADA - U.E. Dr. Francisco Arizaga Luque
// ====================================================================

class BellScheduler {
    constructor() {
        this.calendar = null;
        this.selectedDate = null;
        this.events = [];
        this.currentAdjustment = [];
        this.savedAdjustments = [];
        this.isInitialized = false;
    }

    // ==================== INICIALIZACIÓN ====================
    async initialize() {
        try {
            this.loadThemePreference();
            this.setupEventListeners();
            await this.initializeCalendar();
            await this.loadSavedAdjustments();
            this.loadSummaryEvents();
            this.switchSection('calendarSection');
            
            this.isInitialized = true;
            this.showToast('Sistema de timbres cargado correctamente', 'success');
            
            console.log('✅ Sistema de timbres inicializado correctamente');
        } catch (error) {
            console.error('❌ Error inicializando el sistema:', error);
            this.showToast('Error al cargar el sistema', 'error');
        }
    }

    // ==================== API ESP32 MEJORADA ====================
    api = {
        baseURL: '/api',
        
        async request(endpoint, options = {}) {
            const url = `${this.baseURL}${endpoint}`;
            const config = {
                headers: {
                    'Content-Type': 'application/json',
                    ...options.headers
                },
                ...options
            };

            try {
                const response = await fetch(url, config);
                
                if (!response.ok) {
                    throw new Error(`HTTP error! status: ${response.status}`);
                }
                
                return await response.json();
            } catch (error) {
                console.error(`API Error (${endpoint}):`, error);
                throw error;
            }
        },

        async getEvents() {
            return await this.request('/events');
        },

        async saveEvents(events) {
            return await this.request('/events', {
                method: 'POST',
                body: JSON.stringify(events)
            });
        },

        async getAdjustments() {
            return await this.request('/adjustments');
        },

        async saveAdjustments(adjustments) {
            return await this.request('/adjustments', {
                method: 'POST',
                body: JSON.stringify(adjustments)
            });
        },

        async getCurrentTime() {
            try {
                const time = await this.request('/time');
                return new Date(time.year, time.month - 1, time.day, time.hour, time.minute, time.second);
            } catch (error) {
                console.warn('No se pudo obtener la hora del servidor, usando hora local');
                return new Date();
            }
        }
    }

    // ==================== CALENDARIO MEJORADO ====================
    async initializeCalendar() {
        const calendarEl = document.getElementById('calendar');
        if (!calendarEl) {
            throw new Error('Elemento del calendario no encontrado');
        }

        const now = await this.api.getCurrentTime();

        this.calendar = new FullCalendar.Calendar(calendarEl, {
            initialView: 'dayGridMonth',
            locale: 'es',
            headerToolbar: {
                left: 'prev,next today',
                center: 'title',
                right: 'dayGridMonth,timeGridWeek,timeGridDay'
            },
            buttonText: {
                today: 'Hoy',
                month: 'Mes',
                week: 'Semana',
                day: 'Día'
            },
            nowIndicator: true,
            now: now,
            selectable: true,
            dayMaxEvents: true,
            
            dateClick: (info) => {
                this.handleDateClick(info);
            },
            
            events: async (fetchInfo, successCallback, failureCallback) => {
                try {
                    this.events = await this.api.getEvents();
                    const fcEvents = this.events.map(event => ({
                        id: event.id,
                        title: `${event.title} (${event.duration}s)`,
                        start: `${event.date}T${event.time}`,
                        allDay: false,
                        color: event.date === this.selectedDate ? '#10b981' : '#3b82f6',
                        textColor: '#ffffff',
                        borderColor: event.date === this.selectedDate ? '#059669' : '#2563eb'
                    }));
                    successCallback(fcEvents);
                } catch (error) {
                    console.error('Error cargando eventos:', error);
                    failureCallback(error);
                }
            },
            
            eventClick: (info) => {
                this.handleEventClick(info);
            },
            
            loading: (isLoading) => {
                const calendarContainer = document.querySelector('.calendar-container');
                if (isLoading) {
                    calendarContainer.classList.add('loading');
                } else {
                    calendarContainer.classList.remove('loading');
                }
            }
        });

        this.calendar.render();
    }

    handleDateClick(info) {
        this.selectedDate = info.dateStr;
        const formattedDate = info.date.toLocaleDateString('es-EC', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });
        
        document.getElementById('confirmMessage').textContent = 
            `¿Quieres configurar los timbres del ${formattedDate}?`;
        this.showModal('confirmModal');
    }

    handleEventClick(info) {
        const event = this.events.find(e => e.id === parseInt(info.event.id));
        if (event) {
            this.showEventDetails(event);
        }
    }

    showEventDetails(event) {
        const message = `
            <strong>${event.title}</strong><br>
            Fecha: ${event.date}<br>
            Hora: ${event.time}<br>
            Duración: ${event.duration} segundos
        `;
        
        this.showToast(message, 'info', 5000);
    }

    // ==================== GESTIÓN DE MODALES MEJORADA ====================
    showModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.classList.add('show');
            modal.style.display = 'flex';
        }
    }

    hideModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.classList.remove('show');
            setTimeout(() => {
                modal.style.display = 'none';
            }, 300);
        }
    }

    setupModalEvents() {
        // Confirmación de día
        document.getElementById('confirmAccept').addEventListener('click', () => {
            this.hideModal('confirmModal');
            this.openDayConfiguration();
        });

        document.getElementById('confirmCancel').addEventListener('click', () => {
            this.hideModal('confirmModal');
        });

        // Modal de guardar ajuste
        document.getElementById('saveAdjustmentConfirm').addEventListener('click', () => {
            this.saveCurrentAdjustment();
        });

        document.getElementById('saveAdjustmentCancel').addEventListener('click', () => {
            this.hideModal('saveAdjustmentModal');
        });

        // Botón volver
        document.getElementById('backToCalendar').addEventListener('click', () => {
            this.switchSection('calendarSection');
        });
    }

    openDayConfiguration() {
        if (!this.selectedDate) return;
        // Parse 'YYYY-MM-DD' safely to avoid timezone shifts (new Date('YYYY-MM-DD') can be UTC)
        const parts = String(this.selectedDate).split('-').map(Number);
        const dateObj = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
        const formattedDate = dateObj.toLocaleDateString('es-EC', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        });

        const selectedDateEl = document.getElementById('selectedDate');
        if (selectedDateEl) selectedDateEl.textContent = formattedDate;
        this.loadDayEvents();
        this.switchSection('dayConfigSection');
        this.updateQuickApplyList();
    }

    // ==================== GESTIÓN DE EVENTOS MEJORADA ====================
    async loadDayEvents() {
        if (!this.selectedDate) return;

        const dayEvents = this.events.filter(event => event.date === this.selectedDate);
        const list = document.getElementById('dayEventsList');
        
        if (!list) return;

        list.innerHTML = '';

        if (dayEvents.length === 0) {
            list.innerHTML = `
                <div class="empty-state">
                    🕊️
                    <p>No hay timbres programados para este día</p>
                </div>
            `;
            return;
        }

        dayEvents.sort((a, b) => a.time.localeCompare(b.time));
        
        dayEvents.forEach(event => {
            list.appendChild(this.createEventItem(event, true));
        });
    }

    createEventItem(event, showDelete = false) {
        const div = document.createElement('div');
        div.className = 'event-item';
        div.innerHTML = `
            <div class="event-info">
                <div class="event-time">${event.time}</div>
                <div class="event-title">${event.title}</div>
                <div class="event-duration">${event.duration}s</div>
            </div>
                ${showDelete ? `
                <button class="delete-btn" title="Eliminar timbre">
                    🗑️
                </button>
            ` : ''}
        `;

        if (showDelete) {
            const deleteBtn = div.querySelector('.delete-btn');
            deleteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.deleteEvent(event.id);
            });
        }

        div.addEventListener('click', () => {
            this.showEventDetails(event);
        });

        return div;
    }

    async deleteEvent(eventId) {
        if (!confirm('¿Estás seguro de que quieres eliminar este timbre?')) {
            return;
        }

        try {
            this.events = this.events.filter(event => event.id !== eventId);
            await this.api.saveEvents(this.events);
            
            if (this.selectedDate) {
                this.loadDayEvents();
            }
            
            this.loadSummaryEvents();
            this.calendar.refetchEvents();
            this.showToast('Timbre eliminado correctamente', 'success');
        } catch (error) {
            console.error('Error eliminando evento:', error);
            this.showToast('Error al eliminar el timbre', 'error');
        }
    }

    // ==================== FORMULARIO DE AGREGAR TIMBRE ====================
    setupScheduleForm() {
        const form = document.getElementById('scheduleForm');
        if (!form) return;
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const submitBtn = form.querySelector('button[type="submit"]');
            if (submitBtn) { submitBtn.classList.add('loading'); submitBtn.disabled = true; }
            try {
                await this.addNewEvent();
            } finally {
                if (submitBtn) { submitBtn.classList.remove('loading'); submitBtn.disabled = false; }
            }
        });
    }

    async addNewEvent() {
        const timeInput = document.getElementById('eventTime');
        const durationInput = document.getElementById('eventDuration');
        const titleInput = document.getElementById('eventTitle');

        const time = timeInput.value;
        const duration = parseInt(durationInput.value) || 5;
        const title = titleInput.value.trim() || 'Timbre';

        if (!time) {
            this.showToast('Por favor, ingresa una hora válida', 'warning');
            timeInput.focus();
            return;
        }

        // Evitar duplicados: si ya existe un timbre para la misma fecha y hora
        const existsSame = this.events.some(ev => ev.date === this.selectedDate && ev.time === time);
        if (existsSame) {
            this.showToast('No se puede guardar: ya existe un timbre a esa fecha y hora', 'warning');
            return;
        }

        const newEvent = {
            id: Date.now() + Math.random(),
            date: this.selectedDate,
            time: time,
            duration: duration,
            title: title
        };

        const form = document.getElementById('scheduleForm');
        const submitBtn = form ? form.querySelector('button[type="submit"]') : null;

        try {
            this.events.push(newEvent);
            await this.api.saveEvents(this.events);

            this.loadDayEvents();
            this.loadSummaryEvents();
            this.calendar.refetchEvents();

            // Reset form
            if (form) form.reset();
            const titleEl = document.getElementById('eventTitle');
            if (titleEl) titleEl.value = 'Timbre';

            this.showToast('Timbre agregado correctamente', 'success');
        } catch (error) {
            console.error('Error agregando evento:', error);
            this.showToast('Error al agregar el timbre', 'error');
            // Revert the change if save fails
            this.events = this.events.filter(e => e.id !== newEvent.id);
        } finally {
            // Asegurar que el botón submit no quede en estado de carga
            if (submitBtn) {
                submitBtn.classList.remove('loading');
                submitBtn.disabled = false;
            }
        }
    }

    // ==================== SISTEMA DE AJUSTES MEJORADO ====================
    async loadSavedAdjustments() {
        try {
            this.savedAdjustments = await this.api.getAdjustments();
            this.updateSavedAdjustmentsList();
            this.updateQuickApplyList();
        } catch (error) {
            console.error('Error cargando ajustes:', error);
            this.savedAdjustments = [];
            this.showToast('Error al cargar los ajustes guardados', 'warning');
        }
    }

    updateSavedAdjustmentsList() {
        const container = document.getElementById('savedAdjustmentsList');
        if (!container) return;

        container.innerHTML = '';

        if (this.savedAdjustments.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    🐢
                    <p>No hay ajustes guardados</p>
                </div>
            `;
            return;
        }

        this.savedAdjustments.forEach((adjustment, index) => {
            const card = document.createElement('div');
            card.className = 'saved-adjustment-card';
            card.innerHTML = `
                <div class="saved-adjustment-header">
                        <div class="saved-adjustment-name">
                        🔖
                        ${adjustment.name}
                    </div>
                    <div class="saved-adjustment-count">
                        ${adjustment.events.length} timbres
                    </div>
                </div>
                <div class="saved-adjustment-preview">
                    ${adjustment.events.slice(0, 3).map(event => 
                        `${event.time} - ${event.title}`
                    ).join('<br>')}
                    ${adjustment.events.length > 3 ? '<br>...' : ''}
                </div>
                <div class="saved-adjustment-actions">
                    <button class="apply-adjustment-btn" data-index="${index}">
                        ▶️ Aplicar
                    </button>
                    <button class="delete-adjustment-btn" data-index="${index}">
                        🗑️ Eliminar
                    </button>
                </div>
            `;

            container.appendChild(card);
        });

        // Add event listeners
        container.querySelectorAll('.apply-adjustment-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const index = parseInt(e.target.closest('button').dataset.index);
                this.applySavedAdjustment(index);
            });
        });

        container.querySelectorAll('.delete-adjustment-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const index = parseInt(e.target.closest('button').dataset.index);
                this.deleteSavedAdjustment(index);
            });
        });
    }

    updateQuickApplyList() {
        const container = document.getElementById('quickApplyList');
        if (!container) return;

        container.innerHTML = '';

        if (this.savedAdjustments.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    🐸
                    <p>No hay ajustes disponibles para aplicar</p>
                </div>
            `;
            return;
        }

        this.savedAdjustments.forEach((adjustment, index) => {
            const button = document.createElement('button');
            button.className = 'quick-apply-btn';
            button.innerHTML = `
                ⚡
                ${adjustment.name}
            `;
            button.addEventListener('click', () => {
                this.applySavedAdjustment(index);
            });
            container.appendChild(button);
        });
    }

    async applySavedAdjustment(index) {
        if (!this.selectedDate) {
            this.showToast('Selecciona un día primero', 'warning');
            return;
        }

        const adjustment = this.savedAdjustments[index];
        // Antes de aplicar: comprobar si la plantilla introduciría duplicados
        const existingTimes = this.events
            .filter(ev => ev.date === this.selectedDate)
            .map(ev => ev.time);

        const conflicts = adjustment.events
            .map(ev => ev.time)
            .filter(t => existingTimes.includes(t));

        if (conflicts.length > 0) {
            // Construir mensaje con horas únicas
            const unique = [...new Set(conflicts)];
            this.showToast(`No se puede aplicar: ya existen timbres a las horas: ${unique.join(', ')}`, 'warning');
            return;
        }

        try {
            // Remove existing events for the selected date
            this.events = this.events.filter(event => event.date !== this.selectedDate);

            // Add new events from the adjustment
            const newEvents = adjustment.events.map(event => ({
                id: Date.now() + Math.random(),
                date: this.selectedDate,
                time: event.time,
                duration: event.duration,
                title: event.title
            }));

            this.events.push(...newEvents);
            await this.api.saveEvents(this.events);

            this.loadDayEvents();
            this.loadSummaryEvents();
            this.calendar.refetchEvents();

            this.showToast(`Ajuste "${adjustment.name}" aplicado correctamente`, 'success');
        } catch (error) {
            console.error('Error aplicando ajuste:', error);
            this.showToast('Error al aplicar el ajuste', 'error');
        }
    }

    async deleteSavedAdjustment(index) {
        if (!confirm('¿Estás seguro de que quieres eliminar este ajuste guardado?')) {
            return;
        }

        try {
            this.savedAdjustments.splice(index, 1);
            await this.api.saveAdjustments(this.savedAdjustments);
            
            this.updateSavedAdjustmentsList();
            this.updateQuickApplyList();
            
            this.showToast('Ajuste eliminado correctamente', 'success');
        } catch (error) {
            console.error('Error eliminando ajuste:', error);
            this.showToast('Error al eliminar el ajuste', 'error');
        }
    }

    // ==================== CREACIÓN DE NUEVOS AJUSTES ====================
    setupAdjustmentForm() {
        const form = document.getElementById('adjustmentForm');
        if (!form) return;

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const submitBtn = form.querySelector('button[type="submit"]');
            if (submitBtn) { submitBtn.classList.add('loading'); submitBtn.disabled = true; }
            try {
                await this.addToCurrentAdjustment();
            } finally {
                if (submitBtn) { submitBtn.classList.remove('loading'); submitBtn.disabled = false; }
            }
        });

        document.getElementById('clearAdjustmentBtn').addEventListener('click', () => {
            this.clearCurrentAdjustment();
        });

        document.getElementById('saveAdjustmentBtn').addEventListener('click', () => {
            this.showSaveAdjustmentModal();
        });
    }

    addToCurrentAdjustment() {
        const timeInput = document.getElementById('adjustmentTime');
        const durationInput = document.getElementById('adjustmentDuration');
        const titleInput = document.getElementById('adjustmentTitle');

        const time = timeInput.value;
        const duration = parseInt(durationInput.value) || 5;
        const title = titleInput.value.trim() || 'Timbre';

        if (!time) {
            this.showToast('Por favor, ingresa una hora válida', 'warning');
            timeInput.focus();
            return;
        }

        // Evitar duplicados dentro del mismo ajuste/plantilla (misma hora)
        const existsInAdjustment = this.currentAdjustment.some(ev => ev.time === time);
        if (existsInAdjustment) {
            this.showToast('No se puede agregar: ya existe un timbre a esa hora en este ajuste', 'warning');
            timeInput.focus();
            return;
        }

        this.currentAdjustment.push({ time, duration, title });
        this.currentAdjustment.sort((a, b) => a.time.localeCompare(b.time));
        
        this.updateAdjustmentPreview();
        document.getElementById('saveAdjustmentBtn').disabled = false;
        
        // Reset form but keep title
        timeInput.value = '';
        durationInput.value = '5';
    }

    updateAdjustmentPreview() {
        const list = document.getElementById('adjustmentPreviewList');
        if (!list) return;

        list.innerHTML = '';

        if (this.currentAdjustment.length === 0) {
            list.innerHTML = `
                <div class="empty-state">
                    🕊️
                    <p>No hay timbres en este ajuste</p>
                </div>
            `;
            return;
        }

        this.currentAdjustment.forEach((event, index) => {
            const item = document.createElement('div');
            item.className = 'adjustment-item';
            item.innerHTML = `
                <div class="adjustment-item-info">
                    <div class="adjustment-item-time">${event.time}</div>
                    <div class="adjustment-item-title">${event.title}</div>
                    <div class="adjustment-item-duration">${event.duration}s</div>
                </div>
                <button class="remove-adjustment-btn" data-index="${index}">
                    ❌
                </button>
            `;

            list.appendChild(item);
        });

        // Add event listeners for remove buttons
        list.querySelectorAll('.remove-adjustment-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const index = parseInt(e.target.closest('button').dataset.index);
                this.removeFromCurrentAdjustment(index);
            });
        });
    }

    removeFromCurrentAdjustment(index) {
        this.currentAdjustment.splice(index, 1);
        this.updateAdjustmentPreview();
        
        if (this.currentAdjustment.length === 0) {
            document.getElementById('saveAdjustmentBtn').disabled = true;
        }
    }

    clearCurrentAdjustment() {
        if (this.currentAdjustment.length === 0) return;
        
        if (!confirm('¿Estás seguro de que quieres limpiar todo el ajuste actual?')) {
            return;
        }

        this.currentAdjustment = [];
        this.updateAdjustmentPreview();
        document.getElementById('saveAdjustmentBtn').disabled = true;
    }

    showSaveAdjustmentModal() {
        if (this.currentAdjustment.length === 0) return;
        
        document.getElementById('adjustmentName').value = '';
        this.showModal('saveAdjustmentModal');
    }

    async saveCurrentAdjustment() {
        const nameInput = document.getElementById('adjustmentName');
        const name = nameInput.value.trim();

        if (!name) {
            this.showToast('Por favor, ingresa un nombre para el ajuste', 'warning');
            nameInput.focus();
            return;
        }

        // Check if name already exists
        if (this.savedAdjustments.some(adj => adj.name.toLowerCase() === name.toLowerCase())) {
            this.showToast('Ya existe un ajuste con ese nombre', 'warning');
            nameInput.focus();
            return;
        }

        const confirmBtn = document.getElementById('saveAdjustmentConfirm');
        if (confirmBtn) { confirmBtn.classList.add('loading'); confirmBtn.disabled = true; }

        try {
            const newAdjustment = {
                name: name,
                events: [...this.currentAdjustment]
            };

            this.savedAdjustments.push(newAdjustment);
            await this.api.saveAdjustments(this.savedAdjustments);

            this.hideModal('saveAdjustmentModal');
            this.currentAdjustment = [];
            this.updateAdjustmentPreview();
            document.getElementById('saveAdjustmentBtn').disabled = true;
            
            this.updateSavedAdjustmentsList();
            this.updateQuickApplyList();
            
            this.showToast(`Ajuste "${name}" guardado correctamente`, 'success');
        } catch (error) {
            console.error('Error guardando ajuste:', error);
            this.showToast('Error al guardar el ajuste', 'error');
        }
        finally {
            if (confirmBtn) { confirmBtn.classList.remove('loading'); confirmBtn.disabled = false; }
        }
    }

    // ==================== SISTEMA DE RESUMEN MEJORADO ====================
    loadSummaryEvents() {
        const list = document.getElementById('summaryEventsList');
        if (!list) return;

        list.innerHTML = '';

        if (this.events.length === 0) {
            list.innerHTML = `
                <div class="empty-state">
                    🐢
                    <p>No hay timbres programados</p>
                </div>
            `;
            return;
        }

        // Group events by date
        const eventsByDate = {};
        this.events.forEach(event => {
            if (!eventsByDate[event.date]) {
                eventsByDate[event.date] = [];
            }
            eventsByDate[event.date].push(event);
        });

        // Sort dates and create summary
        Object.keys(eventsByDate)
            .sort()
            .forEach(date => {
                const dateHeader = document.createElement('div');
                dateHeader.className = 'summary-date-header';
                // Parse 'YYYY-MM-DD' safely to avoid timezone shifts
                const parts = String(date).split('-').map(Number);
                const headerDate = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
                const headerLabel = headerDate.toLocaleDateString('es-EC', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric'
                });
                dateHeader.innerHTML = `
                    📅
                    ${headerLabel}
                    <span class="event-count">${eventsByDate[date].length} timbres</span>
                `;
                list.appendChild(dateHeader);

                eventsByDate[date]
                    .sort((a, b) => a.time.localeCompare(b.time))
                    .forEach(event => {
                        list.appendChild(this.createEventItem(event, true));
                    });
            });
    }

    // ==================== SISTEMA DE NAVEGACIÓN Y TEMA ====================
    switchSection(sectionId) {
        // Hide all sections
        document.querySelectorAll('.content-section').forEach(section => {
            section.classList.remove('active');
        });

        // Remove active class from all nav buttons
        document.querySelectorAll('.nav-btn').forEach(button => {
            button.classList.remove('active');
        });

        // Show selected section
        const targetSection = document.getElementById(sectionId);
        if (targetSection) {
            targetSection.classList.add('active');
        }

        // Activate corresponding nav button
        const navButton = document.getElementById(sectionId.replace('Section', 'Tab'));
        if (navButton) {
            navButton.classList.add('active');
        }

        // Special handling for summary section
        if (sectionId === 'summarySection') {
            this.loadSummaryEvents();
        }
    }

    loadThemePreference() {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const storedTheme = localStorage.getItem('theme');
        
        const isDark = storedTheme === 'dark' || (!storedTheme && prefersDark);
        
        if (isDark) {
            document.body.classList.add('dark-mode');
            this.updateThemeButton(true);
        }
    }

    updateThemeButton(isDark) {
        const themeButton = document.getElementById('themeToggleBtn');
        if (!themeButton) return;

        themeButton.innerHTML = isDark ? '☀️ Modo Claro' : '🌙 Modo Oscuro';
    }

    setupNavigation() {
        // Navigation buttons
        document.querySelectorAll('.nav-btn[data-section]').forEach(button => {
            button.addEventListener('click', () => {
                const sectionId = button.getAttribute('data-section');
                this.switchSection(sectionId);
            });
        });

        // Theme toggle
        document.getElementById('themeToggleBtn').addEventListener('click', () => {
            this.toggleTheme();
        });

        // Logout
        document.getElementById('logoutBtn').addEventListener('click', () => {
            this.logout();
        });

        // Export button
        document.getElementById('exportBtn').addEventListener('click', () => {
            this.exportEvents();
        });
    }

    toggleTheme() {
        const isDark = document.body.classList.toggle('dark-mode');
        localStorage.setItem('theme', isDark ? 'dark' : 'light');
        this.updateThemeButton(isDark);
        
        this.showToast(
            `Modo ${isDark ? 'oscuro' : 'claro'} activado`, 
            'success'
        );
    }

    logout() {
        if (confirm('¿Estás seguro de que quieres cerrar sesión?')) {
            localStorage.removeItem('loggedIn');
            window.location.href = '/';
        }
    }

    exportEvents() {
        if (this.events.length === 0) {
            this.showToast('No hay eventos para exportar', 'warning');
            return;
        }

        const header = "Sistema de Timbres - U.E. Dr. Francisco Arizaga Luque\n";
        const date = `Exportado: ${new Date().toLocaleDateString('es-EC')}\n\n`;
        
        const content = this.events
            .sort((a, b) => {
                const dateCompare = a.date.localeCompare(b.date);
                return dateCompare !== 0 ? dateCompare : a.time.localeCompare(b.time);
            })
            .map(event => 
                `${event.date} ${event.time} - ${event.title} (${event.duration} segundos)`
            )
            .join('\n');

        const fullContent = header + date + content;
        
        const blob = new Blob([fullContent], { type: 'text/plain; charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        
        a.href = url;
        a.download = `timbres_${new Date().toISOString().split('T')[0]}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        this.showToast('Eventos exportados correctamente', 'success');
    }

    // ==================== SISTEMA DE NOTIFICACIONES MEJORADO ====================
    showToast(message, type = 'info', duration = 3000) {
        const toastContainer = document.querySelector('.toast-container');
        if (!toastContainer) return;

        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        
        const iconsEmoji = {
            success: '✅',
            error: '❌',
            warning: '⚠️',
            info: 'ℹ️'
        };

        toast.innerHTML = `
            <div class="toast-icon">${iconsEmoji[type] || 'ℹ️'}</div>
            <div class="toast-content">
                <div class="toast-message">${message}</div>
            </div>
            <button class="toast-close">✖️</button>
        `;

        toastContainer.appendChild(toast);

        // Show toast with animation
        setTimeout(() => toast.classList.add('toast-show'), 100);

        // Auto-remove after duration
        const removeToast = () => {
            toast.classList.remove('toast-show');
            setTimeout(() => {
                if (toast.parentNode) {
                    toast.parentNode.removeChild(toast);
                }
            }, 300);
        };

        // Close button
        toast.querySelector('.toast-close').addEventListener('click', removeToast);

        // Auto-remove
        setTimeout(removeToast, duration);
    }

    // ==================== CONFIGURACIÓN DE EVENT LISTENERS ====================
    setupEventListeners() {
        this.setupNavigation();
        this.setupModalEvents();
        this.setupScheduleForm();
        this.setupAdjustmentForm();
        
        // Close modals when clicking outside
        document.addEventListener('click', (e) => {
            if (e.target.classList.contains('modal')) {
                this.hideModal(e.target.id);
            }
        });

        // Close modals with Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                document.querySelectorAll('.modal.show').forEach(modal => {
                    this.hideModal(modal.id);
                });
            }
        });

        // Prevent form submission with Enter key in input fields
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
                const form = e.target.closest('form');
                if (form && form.id !== 'loginForm') {
                    e.preventDefault();
                }
            }
        });
    }
}

// ==================== INICIALIZACIÓN GLOBAL ====================
let bellScheduler;

document.addEventListener('DOMContentLoaded', function() {
    bellScheduler = new BellScheduler();
    bellScheduler.initialize();
});

// Expose to global scope for HTML onclick handlers
window.applySavedAdjustment = (index) => {
    if (bellScheduler) {
        bellScheduler.applySavedAdjustment(index);
    }
};

window.deleteSavedAdjustment = (index) => {
    if (bellScheduler) {
        bellScheduler.deleteSavedAdjustment(index);
    }
};

// Utility function for backward compatibility
function initializeMainApp() {
    if (!bellScheduler) {
        bellScheduler = new BellScheduler();
        bellScheduler.initialize();
    }
}