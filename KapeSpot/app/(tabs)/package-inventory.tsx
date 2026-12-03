// app/(tabs)/package-inventory.tsx
import { useState, useEffect, useMemo } from 'react';
import {
    StyleSheet,
    ScrollView,
    TextInput,
    TouchableOpacity,
    ImageBackground,
    Alert,
    Modal,
    ActivityIndicator,
} from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Feather } from "@expo/vector-icons";
import Navbar from '@/components/Navbar';
import { NetworkScanner } from '@/lib/network-scanner';
import { OfflineSyncService } from '@/lib/offline-sync';
import { useFocusEffect } from '@react-navigation/native';
import React from 'react';
import {
    getFirestore,
    collection,
    getDocs,
    addDoc,
    deleteDoc,
    doc,
    updateDoc,
} from 'firebase/firestore';
import { app } from '@/lib/firebase-config';

// ============ INTERFACES ============
interface Category {
    id: string;
    name: string;
    firebaseId?: string;
    isOffline?: boolean;
}

interface MenuItem {
    id: string;
    name: string;
    code: string;
    category: string;
    stocks: number;
    firebaseId?: string;
    isOffline?: boolean;
}

// ✅ NEW: 1 doc per GROUP (not per item)
interface PackageInventory {
    id: string;
    name: string;
    category: string;
    items: string[];        // array of item names
    stock: number;          // ONE stock value for the whole group
    firebaseId?: string;
    isOffline?: boolean;
    created_at?: string;
}

// ============ MAIN ============
export default function PackageInventoryScreen() {
    const db = getFirestore(app);

    const [userRole, setUserRole] = useState<'user' | 'admin'>('user');
    const [isOnlineMode, setIsOnlineMode] = useState<boolean>(false);
    const [loading, setLoading] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 10;

    const [inventoryList, setInventoryList] = useState<PackageInventory[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [menuItems, setMenuItems] = useState<MenuItem[]>([]);

    // Add Modal
    const [addModalVisible, setAddModalVisible] = useState(false);
    const [inputName, setInputName] = useState('');
    const [selectedCategory, setSelectedCategory] = useState<string>('');
    const [selectedItemNames, setSelectedItemNames] = useState<string[]>([]);
    const [stockInput, setStockInput] = useState('');
    const [saving, setSaving] = useState(false);

    // Dropdowns
    const [categoryDropdownVisible, setCategoryDropdownVisible] = useState(false);
    const [itemDropdownVisible, setItemDropdownVisible] = useState(false);
    const [tempSelectedItems, setTempSelectedItems] = useState<string[]>([]);

    // Table items dropdown
    const [tableItemsModalVisible, setTableItemsModalVisible] = useState(false);
    const [activeTableRow, setActiveTableRow] = useState<PackageInventory | null>(null);

    // ✅ NEW: Edit Stocks Modal
    const [editStocksModalVisible, setEditStocksModalVisible] = useState(false);
    const [editTarget, setEditTarget] = useState<PackageInventory | null>(null);
    const [addStocksInput, setAddStocksInput] = useState('');
    const [updatingStocks, setUpdatingStocks] = useState(false);

    // ============ CONNECTION MODE ============
    const getConnectionMode = async (): Promise<'online' | 'offline'> => {
        try {
            const mode = await NetworkScanner.getApiBaseUrl();
            const isOnline = mode === 'online';
            setIsOnlineMode(isOnline);
            return mode;
        } catch {
            setIsOnlineMode(false);
            return 'offline';
        }
    };

    // ============ USER ============
    useEffect(() => {
        const loadCurrentUser = async () => {
            try {
                const syncService = OfflineSyncService.getInstance();
                const userData = await syncService.getItem('currentUser');
                if (userData) {
                    const user = JSON.parse(userData);
                    setUserRole(user.role || 'user');
                }
            } catch (e) { console.error(e); }
        };
        loadCurrentUser();
    }, []);

    const isAdmin = userRole === 'admin';

    // ============ LOADERS ============
    const loadCategories = async () => {
        try {
            const syncService = OfflineSyncService.getInstance();
            const mode = await getConnectionMode();
            if (mode === 'offline') {
                const offlineCategories = await syncService.getLocalCategories();
                setCategories(offlineCategories.map((c: any) => ({ ...c, isOffline: true })));
                return;
            }
            const snap = await getDocs(collection(db, 'categories'));
            setCategories(snap.docs.map(d => ({
                id: d.id,
                name: d.data().name || '',
                firebaseId: d.id,
                isOffline: false,
            })));
        } catch (e) {
            console.error(e);
            const syncService = OfflineSyncService.getInstance();
            const offlineCategories = await syncService.getLocalCategories();
            setCategories(offlineCategories.map((c: any) => ({ ...c, isOffline: true })));
        }
    };

    const loadMenuItems = async () => {
        try {
            const syncService = OfflineSyncService.getInstance();
            const mode = await getConnectionMode();
            if (mode === 'offline') {
                const offlineItems = await syncService.getItems();
                setMenuItems(offlineItems.map((i: any) => ({
                    ...i,
                    stocks: i.stocks || 0,
                    isOffline: true,
                })));
                return;
            }
            const snap = await getDocs(collection(db, 'items'));
            setMenuItems(snap.docs.map(d => {
                const data = d.data();
                return {
                    id: d.id,
                    name: data.name || '',
                    code: data.code || '',
                    category: data.category || '',
                    stocks: data.stocks || 0,
                    firebaseId: d.id,
                    isOffline: false,
                };
            }));
        } catch (e) {
            console.error(e);
            const syncService = OfflineSyncService.getInstance();
            const offlineItems = await syncService.getItems();
            setMenuItems(offlineItems.map((i: any) => ({
                ...i,
                stocks: i.stocks || 0,
                isOffline: true,
            })));
        }
    };

    const loadInventory = async () => {
        setLoading(true);
        try {
            const syncService = OfflineSyncService.getInstance();
            const mode = await getConnectionMode();
            if (mode === 'offline') {
                const stored = await syncService.getItem('packageInventory');
                setInventoryList(stored ? JSON.parse(stored) : []);
                return;
            }
            const snap = await getDocs(collection(db, 'packageInventory'));
            setInventoryList(snap.docs.map(d => {
                const data = d.data();
                // ✅ Handle both new format (items array) and legacy format (itemName)
                let items: string[] = [];
                if (Array.isArray(data.items)) {
                    items = data.items.filter((x: any) => typeof x === 'string');
                } else if (typeof data.itemName === 'string' && data.itemName) {
                    items = [data.itemName];
                }
                return {
                    id: d.id,
                    name: data.name || '',
                    category: data.category || '',
                    items,
                    stock: typeof data.stock === 'number'
                        ? data.stock
                        : (data.stockPackage || 0),
                    firebaseId: d.id,
                    isOffline: false,
                    created_at: data.created_at || '',
                };
            }));
        } catch (e) {
            console.error(e);
            const syncService = OfflineSyncService.getInstance();
            const stored = await syncService.getItem('packageInventory');
            setInventoryList(stored ? JSON.parse(stored) : []);
        } finally {
            setLoading(false);
        }
    };

    useFocusEffect(
        React.useCallback(() => {
            loadInventory();
            loadCategories();
            loadMenuItems();
        }, [])
    );

    // ============ FILTER & PAGINATION (no grouping needed — 1 doc = 1 row) ============
    const filteredInventory = inventoryList.filter(row =>
        row.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        row.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
        row.items.some(i => i.toLowerCase().includes(searchQuery.toLowerCase()))
    );

    const totalPages = Math.ceil(filteredInventory.length / itemsPerPage);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const paginatedInventory = filteredInventory.slice(startIndex, startIndex + itemsPerPage);

    // ============ FILTERED ITEMS BY CATEGORY ============
    const getFilteredItemsByCategory = () => {
        if (!selectedCategory) return [];
        return menuItems.filter(
            item => item.category.toLowerCase() === selectedCategory.toLowerCase()
        );
    };

    // ============ MODAL OPEN/CLOSE ============
    const openAddModal = () => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can add inventory.');
            return;
        }
        setInputName('');
        setSelectedCategory('');
        setSelectedItemNames([]);
        setStockInput('');
        setTempSelectedItems([]);
        setAddModalVisible(true);
    };

    const closeAddModal = () => {
        setAddModalVisible(false);
        setInputName('');
        setSelectedCategory('');
        setSelectedItemNames([]);
        setStockInput('');
        setTempSelectedItems([]);
        setSaving(false);
    };

    const openItemMultiSelect = () => {
        if (!selectedCategory) {
            Alert.alert('Notice', 'Please select a category first');
            return;
        }
        setTempSelectedItems([...selectedItemNames]);
        setItemDropdownVisible(true);
    };

    const toggleTempItem = (itemName: string) => {
        setTempSelectedItems(prev =>
            prev.includes(itemName)
                ? prev.filter(n => n !== itemName)
                : [...prev, itemName]
        );
    };

    const handleProceedSelection = () => {
        if (tempSelectedItems.length === 0) {
            Alert.alert('Notice', 'Please select at least one item.');
            return;
        }
        setSelectedItemNames(tempSelectedItems);
        setItemDropdownVisible(false);
    };

    const removeSelectedItem = (itemName: string) => {
        setSelectedItemNames(prev => prev.filter(n => n !== itemName));
    };

    // ============ ADD INVENTORY (1 doc per group) ============
    const handleAddInventory = async () => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can add inventory.');
            return;
        }
        if (!inputName.trim()) {
            Alert.alert('Error', 'Please enter a name');
            return;
        }
        if (!selectedCategory.trim()) {
            Alert.alert('Error', 'Please select a category');
            return;
        }
        if (selectedItemNames.length === 0) {
            Alert.alert('Error', 'Please select at least one item');
            return;
        }
        if (!stockInput.trim()) {
            Alert.alert('Error', 'Please enter stock');
            return;
        }
        const stockValue = parseInt(stockInput);
        if (isNaN(stockValue) || stockValue < 0) {
            Alert.alert('Error', 'Please enter a valid stock number');
            return;
        }

        setSaving(true);
        try {
            const syncService = OfflineSyncService.getInstance();
            const mode = await getConnectionMode();
            const created_at = new Date().toISOString();

            const inventoryData = {
                name: inputName.trim(),
                category: selectedCategory,
                items: selectedItemNames,      // ✅ array of items
                stock: stockValue,             // ✅ ONE stock for whole group
                created_at,
            };

            if (mode === 'online') {
                const docRef = await addDoc(collection(db, 'packageInventory'), inventoryData);
                const newItem: PackageInventory = {
                    id: docRef.id,
                    ...inventoryData,
                    firebaseId: docRef.id,
                    isOffline: false,
                };
                // save local backup
                const currentLocal = await syncService.getItem('packageInventory');
                const localList: PackageInventory[] = currentLocal ? JSON.parse(currentLocal) : [];
                localList.push(newItem);
                await syncService.setItem('packageInventory', JSON.stringify(localList));
            } else {
                const newItem: PackageInventory = {
                    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                    ...inventoryData,
                    isOffline: true,
                };
                const currentLocal = await syncService.getItem('packageInventory');
                const localList: PackageInventory[] = currentLocal ? JSON.parse(currentLocal) : [];
                localList.push(newItem);
                await syncService.setItem('packageInventory', JSON.stringify(localList));
            }

            Alert.alert(
                mode === 'online' ? 'Success' : 'Saved Locally',
                mode === 'online'
                    ? `Group "${inputName.trim()}" added to Firebase with stock ${stockValue}!`
                    : `Group "${inputName.trim()}" saved locally with stock ${stockValue}.`
            );

            await loadInventory();
            closeAddModal();
        } catch (e) {
            console.error(e);
            Alert.alert('Error', `Failed to add inventory: ${e instanceof Error ? e.message : 'Unknown'}`);
        } finally {
            setSaving(false);
        }
    };

    // ============ DELETE GROUP ============
    const handleDeleteGroup = (item: PackageInventory) => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can delete inventory.');
            return;
        }
        Alert.alert(
            'Delete Inventory Group',
            `Delete "${item.name} — ${item.category}"?`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            const syncService = OfflineSyncService.getInstance();
                            const mode = await getConnectionMode();

                            const currentLocal = await syncService.getItem('packageInventory');
                            const currentList = currentLocal ? JSON.parse(currentLocal) : [];
                            const updatedList = currentList.filter((x: PackageInventory) => x.id !== item.id);
                            await syncService.setItem('packageInventory', JSON.stringify(updatedList));

                            if (mode === 'online' && item.firebaseId) {
                                try {
                                    await deleteDoc(doc(db, 'packageInventory', item.firebaseId));
                                } catch (e) {
                                    console.log('Firebase delete failed:', e);
                                }
                            }

                            setInventoryList(prev => prev.filter(x => x.id !== item.id));
                            Alert.alert('Success', 'Inventory group deleted!');
                        } catch (e) {
                            console.error(e);
                            Alert.alert('Error', 'Failed to delete inventory.');
                        }
                    }
                }
            ]
        );
    };

    // ============ OPEN TABLE ITEMS DROPDOWN ============
    const openTableItemsDropdown = (row: PackageInventory) => {
        setActiveTableRow(row);
        setTableItemsModalVisible(true);
    };

    // ============ ✅ NEW: EDIT STOCKS ============
    const openEditStocksModal = (row: PackageInventory) => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can edit stocks.');
            return;
        }
        setEditTarget(row);
        setAddStocksInput('');
        setEditStocksModalVisible(true);
    };

    const closeEditStocksModal = () => {
        setEditStocksModalVisible(false);
        setEditTarget(null);
        setAddStocksInput('');
        setUpdatingStocks(false);
    };

    const handleSaveStocks = async () => {
        if (!editTarget) return;

        const addValue = parseInt(addStocksInput);
        if (isNaN(addValue) || addValue <= 0) {
            Alert.alert('Error', 'Please enter a valid stock amount to add (must be greater than 0).');
            return;
        }

        const newTotal = editTarget.stock + addValue;

        setUpdatingStocks(true);
        try {
            const syncService = OfflineSyncService.getInstance();
            const mode = await getConnectionMode();

            // 1) Update Firebase if online and has firebaseId
            if (mode === 'online' && editTarget.firebaseId) {
                const ref = doc(db, 'packageInventory', editTarget.firebaseId);
                await updateDoc(ref, {
                    stock: newTotal,
                    updated_at: new Date().toISOString(),
                });
            }

            // 2) Update local storage
            const currentLocal = await syncService.getItem('packageInventory');
            const localList: PackageInventory[] = currentLocal ? JSON.parse(currentLocal) : [];
            const updatedLocal = localList.map((x: PackageInventory) =>
                x.id === editTarget.id ? { ...x, stock: newTotal } : x
            );
            await syncService.setItem('packageInventory', JSON.stringify(updatedLocal));

            // 3) Update UI state
            setInventoryList(prev =>
                prev.map(x => (x.id === editTarget.id ? { ...x, stock: newTotal } : x))
            );

            Alert.alert(
                'Success',
                `Stocks updated: ${editTarget.stock} + ${addValue} = ${newTotal}${
                    mode === 'online' ? ' (synced to Firebase)' : ' (saved locally)'
                }`
            );

            closeEditStocksModal();
        } catch (e) {
            console.error(e);
            Alert.alert('Error', `Failed to update stocks: ${e instanceof Error ? e.message : 'Unknown'}`);
        } finally {
            setUpdatingStocks(false);
        }
    };

    // ============ RENDER ============
    return (
        <ThemedView style={styles.container}>
            <Navbar activeNav="items" />
            <ImageBackground
                source={require('@/assets/images/kape1.png')}
                style={styles.backgroundImage}
                resizeMode="cover"
            >
                <ThemedView style={styles.content}>
                    <ThemedView style={styles.mainContent}>
                        {/* HEADER */}
                        <ThemedView style={styles.headerSection}>
                            <ThemedView style={styles.headerTopRow}>
                                <ThemedText style={styles.mainTitle}>Stocks</ThemedText>
                                <ThemedView style={styles.headerButtonsRow}>
                                    <TouchableOpacity
                                        style={styles.reloadButton}
                                        onPress={() => {
                                            loadInventory();
                                            loadCategories();
                                            loadMenuItems();
                                        }}
                                    >
                                        <Feather name="refresh-cw" size={18} color="#874E3B" />
                                    </TouchableOpacity>
                                    {isAdmin && (
                                        <TouchableOpacity style={styles.addNewButton} onPress={openAddModal}>
                                            <Feather name="plus" size={16} color="#FFFEEA" />
                                            <ThemedText style={styles.addNewButtonText}>Add New</ThemedText>
                                        </TouchableOpacity>
                                    )}
                                </ThemedView>
                            </ThemedView>

                            <ThemedView style={styles.searchContainer}>
                                <Feather name="search" size={18} color="#874E3B" style={styles.searchIcon} />
                                <TextInput
                                    style={styles.searchInput}
                                    placeholder="Search Name, Category, or Item"
                                    value={searchQuery}
                                    onChangeText={setSearchQuery}
                                    placeholderTextColor="#854442"
                                />
                            </ThemedView>
                        </ThemedView>

                        {/* TABLE */}
                        <ThemedView style={styles.tableSection}>
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={true}
                                contentContainerStyle={styles.horizontalScrollContent}
                                overScrollMode="never"
                            >
                                <ThemedView style={styles.tableContainer}>
                                    <ThemedView style={styles.tableHeader}>
                                        <ThemedText style={[styles.headerText, styles.nameHeader]}>Name</ThemedText>
                                        <ThemedText style={[styles.headerText, styles.categoryHeader]}>Category</ThemedText>
                                        <ThemedText style={[styles.headerText, styles.itemNameHeader]}>Item Name</ThemedText>
                                        <ThemedText style={[styles.headerText, styles.stockHeader]}>Stocks</ThemedText>
                                        {isAdmin && (
                                            <ThemedText style={[styles.headerText, styles.actionsHeader]}>Actions</ThemedText>
                                        )}
                                    </ThemedView>

                                    <ScrollView style={styles.tableBodyScroll}>
                                        {loading ? (
                                            <ThemedView style={styles.loadingContainer}>
                                                <ActivityIndicator size="large" color="#874E3B" />
                                                <ThemedText>Loading inventory...</ThemedText>
                                            </ThemedView>
                                        ) : paginatedInventory.length === 0 ? (
                                            <ThemedView style={styles.emptyContainer}>
                                                <Feather name="package" size={48} color="#D1C4B0" />
                                                <ThemedText>No inventory found</ThemedText>
                                                <ThemedText style={styles.emptySubtext}>Click "Add New" to create one</ThemedText>
                                            </ThemedView>
                                        ) : (
                                            paginatedInventory.map((row, index) => {
                                                const firstItem = row.items[0] || 'N/A';
                                                const hasMore = row.items.length > 1;
                                                return (
                                                    <ThemedView key={`${row.id}-${index}`} style={styles.tableRow}>
                                                        <ThemedText style={[styles.cellText, styles.nameCell]}>
                                                            {row.name}
                                                        </ThemedText>
                                                        <ThemedText style={[styles.cellText, styles.categoryCell]}>
                                                            {row.category}
                                                        </ThemedText>

                                                        <ThemedView style={[styles.itemNameCell, styles.itemNameCellRow]}>
                                                            <ThemedText style={styles.cellText} numberOfLines={1}>
                                                                {firstItem}
                                                            </ThemedText>
                                                            {hasMore && (
                                                                <TouchableOpacity
                                                                    style={styles.itemDropdownBtn}
                                                                    onPress={() => openTableItemsDropdown(row)}
                                                                >
                                                                    <Feather name="chevron-down" size={16} color="#874E3B" />
                                                                </TouchableOpacity>
                                                            )}
                                                        </ThemedView>

                                                        <ThemedText style={[styles.cellText, styles.stockCell]}>
                                                            {row.stock}
                                                        </ThemedText>

                                                        {isAdmin && (
                                                            <ThemedView style={styles.actionsCell}>
                                                                {/* ✅ NEW: Edit Stocks button */}
                                                                <TouchableOpacity
                                                                    style={styles.editButton}
                                                                    onPress={() => openEditStocksModal(row)}
                                                                >
                                                                    <Feather name="edit-2" size={16} color="#874E3B" />
                                                                </TouchableOpacity>
                                                                <TouchableOpacity
                                                                    style={styles.deleteButton}
                                                                    onPress={() => handleDeleteGroup(row)}
                                                                >
                                                                    <Feather name="trash-2" size={16} color="#DC2626" />
                                                                </TouchableOpacity>
                                                            </ThemedView>
                                                        )}
                                                    </ThemedView>
                                                );
                                            })
                                        )}
                                    </ScrollView>
                                </ThemedView>
                            </ScrollView>

                            {filteredInventory.length > 0 && (
                                <ThemedView style={styles.tableFooter}>
                                    <ThemedView style={styles.paginationContainer}>
                                        <ThemedText style={styles.paginationText}>
                                            Total: {filteredInventory.length} groups
                                        </ThemedText>
                                        <ThemedView style={styles.pageNavigation}>
                                            <TouchableOpacity
                                                style={[styles.pageButton, currentPage === 1 && styles.pageButtonDisabled]}
                                                onPress={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                                                disabled={currentPage === 1}
                                            >
                                                <Feather name="chevron-left" size={16} color={currentPage === 1 ? "#9CA3AF" : "#874E3B"} />
                                            </TouchableOpacity>
                                            <ThemedText style={styles.pageIndicator}>
                                                Page {currentPage} of {totalPages || 1}
                                            </ThemedText>
                                            <TouchableOpacity
                                                style={[styles.pageButton, currentPage === totalPages && styles.pageButtonDisabled]}
                                                onPress={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                                                disabled={currentPage === totalPages}
                                            >
                                                <Feather name="chevron-right" size={16} color={currentPage === totalPages ? "#9CA3AF" : "#874E3B"} />
                                            </TouchableOpacity>
                                        </ThemedView>
                                    </ThemedView>
                                </ThemedView>
                            )}
                        </ThemedView>
                    </ThemedView>
                </ThemedView>

                {/* ============ ADD NEW MODAL ============ */}
                <Modal
                    visible={addModalVisible}
                    animationType="slide"
                    transparent={true}
                    onRequestClose={closeAddModal}
                >
                    <ThemedView style={styles.modalOverlay}>
                        <ThemedView style={styles.modalContainer}>
                            <ThemedView style={styles.modalHeader}>
                                <ThemedText style={styles.modalTitle}>Add Package Inventory</ThemedText>
                                <TouchableOpacity style={styles.closeButton} onPress={closeAddModal}>
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            <ScrollView style={styles.modalContentScroll} keyboardShouldPersistTaps="handled">
                                <ThemedView style={styles.modalContent}>
                                    {/* NAME */}
                                    <ThemedView style={styles.inputContainer}>
                                        <ThemedText style={styles.inputLabel}>Name:</ThemedText>
                                        <TextInput
                                            style={styles.textInput}
                                            value={inputName}
                                            onChangeText={setInputName}
                                            placeholder="Enter name"
                                            placeholderTextColor="#9CA3AF"
                                        />
                                    </ThemedView>

                                    {/* CATEGORY */}
                                    <ThemedView style={styles.inputContainer}>
                                        <ThemedText style={styles.inputLabel}>Category:</ThemedText>
                                        <TouchableOpacity
                                            style={styles.dropdownButton}
                                            onPress={() => setCategoryDropdownVisible(true)}
                                        >
                                            <ThemedText style={selectedCategory ? styles.dropdownSelectedText : styles.dropdownPlaceholderText}>
                                                {selectedCategory || 'Select Category'}
                                            </ThemedText>
                                            <Feather name="chevron-down" size={20} color="#874E3B" />
                                        </TouchableOpacity>
                                    </ThemedView>

                                    {/* ITEM NAME */}
                                    <ThemedView style={styles.inputContainer}>
                                        <ThemedText style={styles.inputLabel}>Item Name:</ThemedText>
                                        <TouchableOpacity
                                            style={[styles.dropdownButton, !selectedCategory && styles.dropdownDisabled]}
                                            onPress={openItemMultiSelect}
                                        >
                                            <ThemedText
                                                style={selectedItemNames.length > 0 ? styles.dropdownSelectedText : styles.dropdownPlaceholderText}
                                                numberOfLines={1}
                                            >
                                                {selectedItemNames.length > 0
                                                    ? `${selectedItemNames.length} item(s) selected`
                                                    : (selectedCategory ? 'Select Item(s)' : 'Select category first')}
                                            </ThemedText>
                                            <Feather
                                                name="chevron-down"
                                                size={20}
                                                color={selectedCategory ? "#874E3B" : "#9CA3AF"}
                                            />
                                        </TouchableOpacity>

                                        {selectedItemNames.length > 0 && (
                                            <ThemedView style={styles.chipsContainer}>
                                                {selectedItemNames.map(name => (
                                                    <ThemedView key={name} style={styles.chip}>
                                                        <ThemedText style={styles.chipText}>{name}</ThemedText>
                                                        <TouchableOpacity onPress={() => removeSelectedItem(name)}>
                                                            <Feather name="x" size={14} color="#FFFEEA" />
                                                        </TouchableOpacity>
                                                    </ThemedView>
                                                ))}
                                            </ThemedView>
                                        )}
                                    </ThemedView>

                                    {/* STOCKS (ONE value for the whole group) */}
                                    <ThemedView style={styles.inputContainer}>
                                        <ThemedText style={styles.inputLabel}>Stocks:</ThemedText>
                                        <TextInput
                                            style={styles.textInput}
                                            value={stockInput}
                                            onChangeText={setStockInput}
                                            keyboardType="numeric"
                                            placeholder="Enter stocks"
                                            placeholderTextColor="#9CA3AF"
                                        />
                                    </ThemedView>
                                </ThemedView>
                            </ScrollView>

                            <ThemedView style={styles.modalActions}>
                                <TouchableOpacity
                                    style={styles.cancelModalButton}
                                    onPress={closeAddModal}
                                    disabled={saving}
                                >
                                    <ThemedText style={styles.cancelModalButtonText}>Cancel</ThemedText>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.saveModalButton}
                                    onPress={handleAddInventory}
                                    disabled={saving}
                                >
                                    {saving ? (
                                        <ActivityIndicator size="small" color="#FFFEEA" />
                                    ) : (
                                        <ThemedText style={styles.saveModalButtonText}>Add</ThemedText>
                                    )}
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ThemedView>
                </Modal>

                {/* ============ CATEGORY DROPDOWN ============ */}
                <Modal
                    visible={categoryDropdownVisible}
                    transparent={true}
                    animationType="fade"
                    onRequestClose={() => setCategoryDropdownVisible(false)}
                >
                    <TouchableOpacity
                        style={styles.modalOverlay}
                        activeOpacity={1}
                        onPress={() => setCategoryDropdownVisible(false)}
                    >
                        <ThemedView style={styles.dropdownContainer}>
                            <ThemedView style={styles.dropdownHeader}>
                                <ThemedText style={styles.dropdownTitle}>Select Category</ThemedText>
                                <TouchableOpacity onPress={() => setCategoryDropdownVisible(false)}>
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>
                            <ScrollView style={styles.dropdownScrollView}>
                                {categories.length === 0 ? (
                                    <ThemedView style={styles.emptyDropdown}>
                                        <ThemedText>No categories available</ThemedText>
                                    </ThemedView>
                                ) : (
                                    categories.map((cat) => (
                                        <TouchableOpacity
                                            key={cat.id}
                                            style={[
                                                styles.dropdownOption,
                                                selectedCategory === cat.name && styles.dropdownOptionSelected
                                            ]}
                                            onPress={() => {
                                                setSelectedCategory(cat.name);
                                                setSelectedItemNames([]);
                                                setCategoryDropdownVisible(false);
                                            }}
                                        >
                                            <ThemedText style={[
                                                styles.dropdownOptionText,
                                                selectedCategory === cat.name && styles.dropdownOptionTextSelected
                                            ]}>
                                                {cat.name}
                                            </ThemedText>
                                        </TouchableOpacity>
                                    ))
                                )}
                            </ScrollView>
                        </ThemedView>
                    </TouchableOpacity>
                </Modal>

                {/* ============ ITEM MULTI-SELECT ============ */}
                <Modal
                    visible={itemDropdownVisible}
                    transparent={true}
                    animationType="fade"
                    onRequestClose={() => setItemDropdownVisible(false)}
                >
                    <ThemedView style={styles.modalOverlay}>
                        <ThemedView style={styles.dropdownContainer}>
                            <ThemedView style={styles.dropdownHeader}>
                                <ThemedText style={styles.dropdownTitle}>
                                    Select Items ({selectedCategory})
                                </ThemedText>
                                <TouchableOpacity onPress={() => setItemDropdownVisible(false)}>
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            {getFilteredItemsByCategory().length > 0 && (
                                <TouchableOpacity
                                    style={styles.selectAllRow}
                                    onPress={() => {
                                        const allNames = getFilteredItemsByCategory().map(i => i.name);
                                        if (tempSelectedItems.length === allNames.length) {
                                            setTempSelectedItems([]);
                                        } else {
                                            setTempSelectedItems(allNames);
                                        }
                                    }}
                                >
                                    <Feather
                                        name={tempSelectedItems.length === getFilteredItemsByCategory().length ? 'check-square' : 'square'}
                                        size={18}
                                        color="#874E3B"
                                    />
                                    <ThemedText style={styles.selectAllText}>Select All</ThemedText>
                                </TouchableOpacity>
                            )}

                            <ScrollView style={styles.dropdownScrollView}>
                                {getFilteredItemsByCategory().length === 0 ? (
                                    <ThemedView style={styles.emptyDropdown}>
                                        <ThemedText>No items in this category</ThemedText>
                                    </ThemedView>
                                ) : (
                                    getFilteredItemsByCategory().map((item) => {
                                        const checked = tempSelectedItems.includes(item.name);
                                        return (
                                            <TouchableOpacity
                                                key={item.id}
                                                style={[
                                                    styles.multiSelectOption,
                                                    checked && styles.multiSelectOptionSelected
                                                ]}
                                                onPress={() => toggleTempItem(item.name)}
                                            >
                                                <Feather
                                                    name={checked ? 'check-square' : 'square'}
                                                    size={18}
                                                    color={checked ? '#FFFEEA' : '#874E3B'}
                                                />
                                                <ThemedText style={[
                                                    styles.dropdownOptionText,
                                                    checked && styles.dropdownOptionTextSelected,
                                                    { marginLeft: 10, flex: 1 }
                                                ]}>
                                                    {item.name}
                                                </ThemedText>
                                            </TouchableOpacity>
                                        );
                                    })
                                )}
                            </ScrollView>

                            <ThemedView style={styles.proceedContainer}>
                                <ThemedText style={styles.proceedCount}>
                                    {tempSelectedItems.length} selected
                                </ThemedText>
                                <TouchableOpacity
                                    style={styles.proceedButton}
                                    onPress={handleProceedSelection}
                                >
                                    <ThemedText style={styles.proceedButtonText}>Proceed</ThemedText>
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ThemedView>
                </Modal>

                {/* ============ TABLE ITEMS DROPDOWN ============ */}
                <Modal
                    visible={tableItemsModalVisible}
                    transparent={true}
                    animationType="fade"
                    onRequestClose={() => {
                        setTableItemsModalVisible(false);
                        setActiveTableRow(null);
                    }}
                >
                    <TouchableOpacity
                        style={styles.modalOverlay}
                        activeOpacity={1}
                        onPress={() => {
                            setTableItemsModalVisible(false);
                            setActiveTableRow(null);
                        }}
                    >
                        <ThemedView style={styles.dropdownContainer}>
                            <ThemedView style={styles.dropdownHeader}>
                                <ThemedText style={styles.dropdownTitle}>
                                    {activeTableRow?.name} — {activeTableRow?.category}
                                </ThemedText>
                                <TouchableOpacity onPress={() => {
                                    setTableItemsModalVisible(false);
                                    setActiveTableRow(null);
                                }}>
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            <ScrollView style={styles.dropdownScrollView}>
                                {(activeTableRow?.items.length ?? 0) === 0 ? (
                                    <ThemedView style={styles.emptyDropdown}>
                                        <ThemedText>No items</ThemedText>
                                    </ThemedView>
                                ) : (
                                    activeTableRow?.items.map((itemName, idx) => (
                                        <ThemedView key={`${itemName}-${idx}`} style={styles.tableItemsRow}>
                                            <ThemedText style={styles.tableItemsName}>
                                                {itemName}
                                            </ThemedText>
                                        </ThemedView>
                                    ))
                                )}
                            </ScrollView>

                            <ThemedView style={styles.tableItemsFooter}>
                                <ThemedText style={styles.tableItemsTotalLabel}>Total Stocks</ThemedText>
                                <ThemedText style={styles.tableItemsTotalValue}>
                                    {activeTableRow?.stock ?? 0}
                                </ThemedText>
                            </ThemedView>
                        </ThemedView>
                    </TouchableOpacity>
                </Modal>

                {/* ============ ✅ NEW: EDIT STOCKS MODAL ============ */}
                <Modal
                    visible={editStocksModalVisible}
                    animationType="slide"
                    transparent={true}
                    onRequestClose={closeEditStocksModal}
                >
                    <ThemedView style={styles.modalOverlay}>
                        <ThemedView style={styles.modalContainer}>
                            <ThemedView style={styles.modalHeader}>
                                <ThemedText style={styles.modalTitle}>
                                    Edit Stocks — {editTarget?.name}
                                </ThemedText>
                                <TouchableOpacity style={styles.closeButton} onPress={closeEditStocksModal}>
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            <ScrollView style={styles.modalContentScroll} keyboardShouldPersistTaps="handled">
                                <ThemedView style={styles.modalContent}>
                                    {/* Item name / group name info */}
                                    <ThemedView style={styles.editStockInfoRow}>
                                        <ThemedText style={styles.editStockInfoLabel}>Category:</ThemedText>
                                        <ThemedText style={styles.editStockInfoValue}>{editTarget?.category}</ThemedText>
                                    </ThemedView>
                                    <ThemedView style={styles.editStockInfoRow}>
                                        <ThemedText style={styles.editStockInfoLabel}>Items:</ThemedText>
                                        <ThemedText style={styles.editStockInfoValue} numberOfLines={2}>
                                            {editTarget?.items.join(', ') || '—'}
                                        </ThemedText>
                                    </ThemedView>

                                    {/* CURRENT STOCKS (read-only) */}
                                    <ThemedView style={styles.inputContainer}>
                                        <ThemedText style={styles.inputLabel}>Current Stocks:</ThemedText>
                                        <ThemedView style={styles.readOnlyBox}>
                                            <ThemedText style={styles.readOnlyText}>
                                                {editTarget?.stock ?? 0}
                                            </ThemedText>
                                        </ThemedView>
                                    </ThemedView>

                                    {/* ADD STOCKS (editable) */}
                                    <ThemedView style={styles.inputContainer}>
                                        <ThemedText style={styles.inputLabel}>Add Stocks:</ThemedText>
                                        <TextInput
                                            style={styles.textInput}
                                            value={addStocksInput}
                                            onChangeText={(t) => setAddStocksInput(t.replace(/[^0-9]/g, ''))}
                                            keyboardType="numeric"
                                            placeholder="Enter amount to add"
                                            placeholderTextColor="#9CA3AF"
                                        />
                                    </ThemedView>

                                    {/* Preview new total */}
                                    {addStocksInput.trim() !== '' && !isNaN(parseInt(addStocksInput)) && (
                                        <ThemedView style={styles.previewTotalBox}>
                                            <ThemedText style={styles.previewTotalLabel}>New Total:</ThemedText>
                                            <ThemedText style={styles.previewTotalValue}>
                                                {(editTarget?.stock ?? 0) + (parseInt(addStocksInput) || 0)}
                                            </ThemedText>
                                        </ThemedView>
                                    )}
                                </ThemedView>
                            </ScrollView>

                            <ThemedView style={styles.modalActions}>
                                <TouchableOpacity
                                    style={styles.cancelModalButton}
                                    onPress={closeEditStocksModal}
                                    disabled={updatingStocks}
                                >
                                    <ThemedText style={styles.cancelModalButtonText}>Cancel</ThemedText>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.saveModalButton}
                                    onPress={handleSaveStocks}
                                    disabled={updatingStocks}
                                >
                                    {updatingStocks ? (
                                        <ActivityIndicator size="small" color="#FFFEEA" />
                                    ) : (
                                        <ThemedText style={styles.saveModalButtonText}>Save Changes</ThemedText>
                                    )}
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ThemedView>
                </Modal>
            </ImageBackground>
        </ThemedView>
    );
}

// ============ STYLES ============
const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#FFFEEA' },
    backgroundImage: { flex: 1 },
    content: { flex: 1, padding: 16, backgroundColor: 'transparent' },
    mainContent: { flex: 1, borderRadius: 12, backgroundColor: 'transparent' },
    horizontalScrollContent: { flexGrow: 1 },

    headerSection: {
        backgroundColor: "rgba(223, 204, 175, 0.7)",
        borderRadius: 12, padding: 12,
        borderWidth: 1, borderColor: '#854442',
        marginBottom: 10,
    },
    headerTopRow: {
        flexDirection: 'row', justifyContent: 'space-between',
        alignItems: 'center', marginBottom: 12,
        backgroundColor: 'transparent',
    },
    headerButtonsRow: {
        flexDirection: 'row', alignItems: 'center',
        gap: 12, backgroundColor: 'transparent',
    },
    mainTitle: {
        fontSize: 28, color: '#854442',
        fontFamily: 'LobsterTwoItalic',
        backgroundColor: 'transparent',
    },
    reloadButton: {
        width: 38, height: 38, borderRadius: 8,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#854442',
    },
    addNewButton: {
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: '#854442',
        paddingHorizontal: 12, paddingVertical: 8,
        borderRadius: 8, gap: 6,
    },
    addNewButtonText: { color: '#FFFEEA', fontSize: 14, fontWeight: 'bold' },

    searchContainer: {
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: 'rgba(255, 254, 234, 0.95)',
        borderWidth: 1, borderColor: '#854442',
        borderRadius: 8,
        paddingHorizontal: 12, paddingVertical: 8,
        width: '100%',
    },
    searchIcon: { marginRight: 8 },
    searchInput: { flex: 1, fontSize: 14, color: '#5A3921' },

    tableSection: {
        flex: 1,
        backgroundColor: "rgba(223, 204, 175, 0.7)",
        borderRadius: 12, borderWidth: 1,
        borderColor: '#854442', overflow: 'hidden',
    },
    tableContainer: { minWidth: 80, backgroundColor: 'rgba(223, 204, 175, 0.7)' },
    tableBodyScroll: { maxHeight: 800},
    tableHeader: {
        flexDirection: 'row',
        backgroundColor: '#854442',
        paddingVertical: 12, paddingHorizontal: 8,
        borderBottomWidth: 2, borderBottomColor: '#854442',
    },
    headerText: { fontWeight: 'bold', color: '#FFFEEA', fontSize: 14 },
    tableRow: {
        flexDirection: 'row', alignItems: 'center',
        paddingVertical: 12, paddingHorizontal: 8,
        borderBottomWidth: 1, borderBottomColor: '#E8D8C8',
        backgroundColor: "rgba(255, 254, 234, 0.95)",
    },
    cellText: { fontSize: 13, color: '#5A3921', fontWeight: '500' },

    nameHeader: { width: 160, textAlign: 'center' },
    nameCell: { width: 160, textAlign: 'center', fontWeight: '700', color: '#5A3921' },

    categoryHeader: { width: 180, textAlign: 'center' },
    itemNameHeader: { width: 300, textAlign: 'left', paddingLeft: 8 },
    stockHeader: { width: 120, textAlign: 'center' },
    actionsHeader: { width: 130, textAlign: 'center' },

    categoryCell: { width: 180, textAlign: 'center', fontWeight: '700', color: '#874E3B' },
    itemNameCell: { width: 300, textAlign: 'left', paddingLeft: 8 },
    itemNameCellRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingRight: 8,
        backgroundColor: '#F5E6D3'
    },
    itemDropdownBtn: {
        width: 28,
        height: 28,
        borderRadius: 6,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#854442',
    },
    stockCell: {
        width: 120, textAlign: 'center',
        fontWeight: 'bold', fontSize: 16, color: '#874E3B',
    },
    actionsCell: {
        width: 130, flexDirection: 'row',
        justifyContent: 'center', alignItems: 'center',
        gap: 8, backgroundColor: 'transparent',
    },
    editButton: {
        width: 32, height: 32, borderRadius: 6,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#874E3B',
    },
    deleteButton: {
        width: 32, height: 32, borderRadius: 6,
        backgroundColor: '#FEE2E2',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#DC2626',
    },

    loadingContainer: { padding: 40, alignItems: 'center', gap: 12, backgroundColor: 'transparent' },
    emptyContainer: { padding: 40, alignItems: 'center', gap: 8, backgroundColor: 'transparent' },
    emptySubtext: { fontSize: 12, color: '#9CA3AF', fontStyle: 'italic' },

    tableFooter: {
        padding: 16,
        borderTopWidth: 1, borderTopColor: '#854442',
        backgroundColor: '#F5E6D3',
    },
    paginationContainer: {
        flexDirection: 'row', justifyContent: 'space-between',
        alignItems: 'center', backgroundColor: 'transparent',
    },
    paginationText: { fontSize: 13, color: '#5A3921', fontWeight: '600' },
    pageNavigation: {
        flexDirection: 'row', alignItems: 'center',
        gap: 8, backgroundColor: 'transparent',
    },
    pageButton: {
        width: 32, height: 32, borderRadius: 4,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#854442',
    },
    pageButtonDisabled: { backgroundColor: '#F3F4F6', borderColor: '#D1D5DB' },
    pageIndicator: { fontSize: 13, color: '#5A3921', fontWeight: '500', marginHorizontal: 8 },

    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        justifyContent: 'center', alignItems: 'center',
        zIndex: 1000,
    },
    modalContainer: {
        width: '80%', maxWidth: 600,
        backgroundColor: '#EDECD8',
        borderRadius: 12,
        borderWidth: 2, borderColor: '#854442',
        padding: 0,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3, shadowRadius: 8, elevation: 10,
    },
    modalHeader: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        padding: 16, borderBottomWidth: 1, borderBottomColor: '#E8D8C8',
        backgroundColor: '#F5E6D3',
        borderTopLeftRadius: 10, borderTopRightRadius: 10,
    },
    modalTitle: {
        fontSize: 18, fontWeight: 'bold', color: '#874E3B',
        fontFamily: 'LobsterTwoRegular',
    },
    closeButton: {
        width: 32, height: 32, borderRadius: 16,
        backgroundColor: '#FFFEEA',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#854442',
    },
    modalContentScroll: { maxHeight: 500 },
    modalContent: { padding: 20, backgroundColor: 'transparent' },
    modalActions: {
        flexDirection: 'row', justifyContent: 'flex-end', gap: 12,
        padding: 16, borderTopWidth: 1, borderTopColor: '#E8D8C8',
        backgroundColor: '#F5E6D3',
        borderBottomLeftRadius: 10, borderBottomRightRadius: 10,
    },
    cancelModalButton: {
        paddingHorizontal: 20, paddingVertical: 10,
        borderRadius: 6, backgroundColor: '#E8D8C8',
        borderWidth: 1, borderColor: '#854442',
    },
    cancelModalButtonText: { color: '#854442', fontSize: 14, fontWeight: 'bold' },
    saveModalButton: {
        paddingHorizontal: 20, paddingVertical: 10,
        borderRadius: 6, backgroundColor: '#854442',
        minWidth: 90, alignItems: 'center',
    },
    saveModalButtonText: { color: '#FFFEEA', fontSize: 14, fontWeight: 'bold' },

    inputContainer: { marginTop: 16, backgroundColor: 'transparent' },
    inputLabel: { fontSize: 15, color: '#5A3921', fontWeight: '600', marginBottom: 8 },
    textInput: {
        backgroundColor: '#EDECD8',
        borderWidth: 2,
        borderColor: '#854442',
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 12,
        fontSize: 15,
        color: '#5A3921',
        minHeight: 48,
    },
    dropdownButton: {
        backgroundColor: '#EDECD8',
        borderWidth: 2,
        borderColor: '#854442', borderRadius: 8,
        paddingHorizontal: 12, paddingVertical: 12,
        flexDirection: 'row', justifyContent: 'space-between',
        alignItems: 'center', minHeight: 48,
    },
    dropdownDisabled: { backgroundColor: '#E2E1CD', borderColor: '#854442' },
    dropdownSelectedText: { fontSize: 15, color: '#5A3921', fontWeight: '500' },
    dropdownPlaceholderText: { fontSize: 15, color: '#5A3921' },

    chipsContainer: {
        flexDirection: 'row', flexWrap: 'wrap',
        gap: 8, marginTop: 10, backgroundColor: 'transparent',
    },
    chip: {
        flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: '#874E3B',
        paddingVertical: 6, paddingHorizontal: 10,
        borderRadius: 16,
    },
    chipText: { color: '#FFFEEA', fontSize: 12, fontWeight: '600' },

    dropdownContainer: {
        backgroundColor: '#EDECD8',
        borderRadius: 12,
        borderWidth: 2, borderColor: '#854442',
        width: '80%', maxWidth: 500,
        maxHeight: 550, overflow: 'hidden',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3, shadowRadius: 8, elevation: 10,
    },
    dropdownHeader: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        paddingHorizontal: 16, paddingVertical: 12,
        borderBottomWidth: 1, borderBottomColor: '#854442',
        backgroundColor: '#EDECD8',
    },
    dropdownTitle: {
        fontSize: 16, fontWeight: 'bold',
        color: '#874E3B', fontFamily: 'LobsterTwoRegular',
    },
    dropdownScrollView: { maxHeight: 360},
    dropdownOption: {
        paddingHorizontal: 16, paddingVertical: 14,
        borderBottomWidth: 1, borderBottomColor: '#D9D8C2',
    },
    dropdownOptionSelected: { backgroundColor: '#874E3B' },
    dropdownOptionText: { fontSize: 15, color: '#5A3921', fontWeight: '500' },
    dropdownOptionTextSelected: { color: '#FFFEEA', fontWeight: 'bold' },
    emptyDropdown: { padding: 24, alignItems: 'center', backgroundColor: 'transparent' },

    multiSelectOption: {
        flexDirection: 'row', alignItems: 'center',
        paddingHorizontal: 16, paddingVertical: 14,
        borderBottomWidth: 1, borderBottomColor: '#D9D8C2',
    },
    multiSelectOptionSelected: { backgroundColor: '#874E3B' },

    selectAllRow: {
        flexDirection: 'row', alignItems: 'center',
        paddingHorizontal: 16, paddingVertical: 12,
        backgroundColor: '#D9D8C2',
        borderBottomWidth: 1, borderBottomColor: '#B8B79D',
        gap: 10,
    },
    selectAllText: { fontSize: 14, fontWeight: '700', color: '#874E3B' },

    proceedContainer: {
        flexDirection: 'row', justifyContent: 'space-between',
        alignItems: 'center', padding: 14,
        backgroundColor: '#E2E1CD',
        borderTopWidth: 1, borderTopColor: '#B8B79D',
    },
    proceedCount: { fontSize: 13, fontWeight: '600', color: '#5A3921' },
    proceedButton: {
        backgroundColor: '#874E3B',
        paddingHorizontal: 20, paddingVertical: 10,
        borderRadius: 8,
    },
    proceedButtonText: { color: '#FFFEEA', fontWeight: 'bold', fontSize: 14 },

    tableItemsRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: '#874E3B',
        backgroundColor: '#EDECD8'
    },
    tableItemsName: {
        fontSize: 14,
        color: '#5A3921',
        fontWeight: '500',
        flex: 1,
    },
    tableItemsFooter: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 14,
        backgroundColor: '#E2E1CD',
        borderTopWidth: 1,
        borderTopColor: '#874E3B',
    },
    tableItemsTotalLabel: {
        fontSize: 14,
        fontWeight: '700',
        color: '#5A3921',
    },
    tableItemsTotalValue: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#874E3B',
    },

    // ✅ NEW: Edit Stocks styles
    editStockInfoRow: {
        flexDirection: 'row',
        marginBottom: 6,
        backgroundColor: 'transparent',
    },
    editStockInfoLabel: {
        width: 80,
        fontSize: 13,
        color: '#5A3921',
        fontWeight: '600',
    },
    editStockInfoValue: {
        flex: 1,
        fontSize: 13,
        color: '#874E3B',
        fontWeight: '500',
    },
    readOnlyBox: {
        backgroundColor: '#E2E1CD',
        borderWidth: 2,
        borderColor: '#B8B79D',
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 12,
        minHeight: 48,
        justifyContent: 'center',
    },
    readOnlyText: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#874E3B',
    },
    previewTotalBox: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: 16,
        padding: 12,
        backgroundColor: '#D4EDDA',
        borderRadius: 8,
        borderWidth: 1,
        borderColor: '#16A34A',
    },
    previewTotalLabel: {
        fontSize: 14,
        fontWeight: '700',
        color: '#166534',
    },
    previewTotalValue: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#166534',
    },
});