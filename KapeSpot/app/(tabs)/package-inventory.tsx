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
}

interface MenuItem {
    id: string;
    name: string;
    code: string;
    category: string;
    stocks: number;
    firebaseId?: string;
}

interface PackageInventory {
    id: string;
    name: string;
    category: string;
    items: string[];
    stock: number;
    firebaseId?: string;
    created_at?: string;
    updated_at?: string;
    last_add_stocks_at?: string;
}

interface SavedGroupEntry {
    category: string;
    cancelled: boolean;
    items: { name: string; cancelled: boolean }[];
}

// ============ MAIN ============
export default function PackageInventoryScreen() {
    const db = getFirestore(app);

    const [userRole, setUserRole] = useState<'user' | 'admin'>('user');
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

    // Saved groups
    const [savedGroups, setSavedGroups] = useState<SavedGroupEntry[]>([]);

    // Preview modal
    const [previewModalVisible, setPreviewModalVisible] = useState(false);

    // Dropdowns
    const [categoryDropdownVisible, setCategoryDropdownVisible] = useState(false);
    const [itemDropdownVisible, setItemDropdownVisible] = useState(false);
    const [tempSelectedItems, setTempSelectedItems] = useState<string[]>([]);

    // Table items dropdown
    const [tableItemsModalVisible, setTableItemsModalVisible] = useState(false);
    const [activeTableRow, setActiveTableRow] = useState<PackageInventory | null>(null);

    // Table category dropdown
    const [tableCategoriesModalVisible, setTableCategoriesModalVisible] = useState(false);
    const [activeCategoryRow, setActiveCategoryRow] = useState<PackageInventory | null>(null);

    // Row details modal
    const [rowDetailsModalVisible, setRowDetailsModalVisible] = useState(false);
    const [rowDetailsTarget, setRowDetailsTarget] = useState<PackageInventory | null>(null);

    // Edit Stocks Modal
    const [editStocksModalVisible, setEditStocksModalVisible] = useState(false);
    const [editTarget, setEditTarget] = useState<PackageInventory | null>(null);
    const [currentStocksInput, setCurrentStocksInput] = useState('');
    const [addStocksInput, setAddStocksInput] = useState('');
    const [updatingStocks, setUpdatingStocks] = useState(false);

    // ADD ITEMS MODAL (appends to existing record)
    const [addItemsModalVisible, setAddItemsModalVisible] = useState(false);
    const [addItemsTarget, setAddItemsTarget] = useState<PackageInventory | null>(null);
    const [addItemsCategory, setAddItemsCategory] = useState<string>('');
    const [addItemsSelected, setAddItemsSelected] = useState<string[]>([]);
    const [addItemsTempSelected, setAddItemsTempSelected] = useState<string[]>([]);
    const [addItemsSavedGroups, setAddItemsSavedGroups] = useState<SavedGroupEntry[]>([]);
    const [addItemsPreviewVisible, setAddItemsPreviewVisible] = useState(false);
    const [addItemsCategoryDropdownVisible, setAddItemsCategoryDropdownVisible] = useState(false);
    const [addItemsItemDropdownVisible, setAddItemsItemDropdownVisible] = useState(false);
    const [addItemsSaving, setAddItemsSaving] = useState(false);

    // ============ USER ============
    useEffect(() => {
        const loadCurrentUser = async () => {
            try {
                const snap = await getDocs(collection(db, 'users'));
                const adminDoc = snap.docs.find(d => {
                    const data = d.data();
                    return data.role === 'admin';
                });
                if (adminDoc) {
                    const user = adminDoc.data();
                    setUserRole(user.role || 'user');
                }
            } catch (e) {
                console.error('Error loading current user:', e);
            }
        };
        loadCurrentUser();
    }, []);

    const isAdmin = userRole === 'admin';

    // ============ LOADERS ============
    const loadCategories = async () => {
        try {
            const snap = await getDocs(collection(db, 'categories'));
            setCategories(snap.docs.map(d => ({
                id: d.id,
                name: d.data().name || '',
                firebaseId: d.id,
            })));
        } catch (e) {
            console.error('Error loading categories:', e);
            Alert.alert('Error', 'Failed to load categories from Firebase.');
            setCategories([]);
        }
    };

    const loadMenuItems = async () => {
        try {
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
                };
            }));
        } catch (e) {
            console.error('Error loading menu items:', e);
            Alert.alert('Error', 'Failed to load menu items from Firebase.');
            setMenuItems([]);
        }
    };

    const loadInventory = async () => {
        setLoading(true);
        try {
            const snap = await getDocs(collection(db, 'packageInventory'));
            setInventoryList(snap.docs.map(d => {
                const data = d.data();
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
                    created_at: data.created_at || '',
                    updated_at: data.updated_at || '',
                    last_add_stocks_at: data.last_add_stocks_at || '',
                };
            }));
        } catch (e) {
            console.error('Error loading inventory:', e);
            Alert.alert('Error', 'Failed to load inventory from Firebase.');
            setInventoryList([]);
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

    // ============ FILTER & PAGINATION ============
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

    const getAddItemsFilteredItems = () => {
        if (!addItemsCategory) return [];
        return menuItems.filter(
            item => item.category.toLowerCase() === addItemsCategory.toLowerCase()
        );
    };

    // ============ HELPERS ============
    const splitCategories = (cat: string): string[] => {
        if (!cat) return [];
        return cat.split(',').map(c => c.trim()).filter(c => c.length > 0);
    };

    const formatDate = (iso: string | undefined): string => {
        if (!iso) return '—';
        try {
            const d = new Date(iso);
            if (isNaN(d.getTime())) return '—';
            return d.toLocaleString('en-US', {
                year: 'numeric',
                month: 'short',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                hour12: true,
            });
        } catch {
            return '—';
        }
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
        setSavedGroups([]);
        setAddModalVisible(true);
    };

    const closeAddModal = () => {
        setAddModalVisible(false);
        setInputName('');
        setSelectedCategory('');
        setSelectedItemNames([]);
        setStockInput('');
        setTempSelectedItems([]);
        setSavedGroups([]);
        setSaving(false);
        setPreviewModalVisible(false);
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

    // ============ SAVE (stage) ============
    const handleSaveGroup = () => {
        if (!selectedCategory.trim()) {
            Alert.alert('Error', 'Please select a category.');
            return;
        }
        if (selectedItemNames.length === 0) {
            Alert.alert('Error', 'Please select at least one item.');
            return;
        }

        const exists = savedGroups.some(
            g =>
                g.category.toLowerCase() === selectedCategory.toLowerCase() &&
                g.items.map(i => i.name).join('|') === selectedItemNames.join('|')
        );
        if (exists) {
            Alert.alert('Notice', 'This category and item combination is already saved.');
            return;
        }

        const entry: SavedGroupEntry = {
            category: selectedCategory,
            cancelled: false,
            items: selectedItemNames.map(n => ({ name: n, cancelled: false })),
        };

        setSavedGroups(prev => [...prev, entry]);

        setSelectedCategory('');
        setSelectedItemNames([]);
        setTempSelectedItems([]);
    };

    // ============ TOGGLE ITEM CANCEL ============
    const toggleCancelSavedItem = (groupIndex: number, itemIndex: number) => {
        setSavedGroups(prev =>
            prev.map((g, gi) => {
                if (gi !== groupIndex) return g;
                if (g.cancelled) return g;
                return {
                    ...g,
                    items: g.items.map((it, ii) =>
                        ii === itemIndex ? { ...it, cancelled: !it.cancelled } : it
                    ),
                };
            })
        );
    };

    // ============ TOGGLE CATEGORY CANCEL ============
    const toggleCancelSavedCategory = (groupIndex: number) => {
        setSavedGroups(prev =>
            prev.map((g, gi) => {
                if (gi !== groupIndex) return g;
                const newCancelled = !g.cancelled;
                return {
                    ...g,
                    cancelled: newCancelled,
                    items: g.items.map(it => ({ ...it, cancelled: newCancelled })),
                };
            })
        );
    };

    // ============ OK BUTTON ============
    const handlePreviewOk = () => {
        const cleaned: SavedGroupEntry[] = [];
        savedGroups.forEach(g => {
            if (g.cancelled) return;
            const remainingItems = g.items.filter(it => !it.cancelled);
            if (remainingItems.length === 0) return;
            cleaned.push({
                category: g.category,
                cancelled: false,
                items: remainingItems.map(it => ({ name: it.name, cancelled: false })),
            });
        });

        setSavedGroups(cleaned);
        setPreviewModalVisible(false);
    };

    // ============ ADD INVENTORY ============
    const handleAddInventory = async () => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can add inventory.');
            return;
        }
        if (!inputName.trim()) {
            Alert.alert('Error', 'Please enter a name');
            return;
        }
        if (savedGroups.length === 0) {
            Alert.alert('Error', 'Please save at least one category + item group first.');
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

        const allItems: string[] = [];
        const categorySet = new Set<string>();
        savedGroups.forEach(g => {
            if (g.cancelled) return;
            categorySet.add(g.category);
            g.items.forEach(it => {
                if (!it.cancelled) allItems.push(it.name);
            });
        });

        if (allItems.length === 0) {
            Alert.alert('Error', 'All items are cancelled. Please keep at least one item.');
            return;
        }

        setSaving(true);
        try {
            const created_at = new Date().toISOString();

            const inventoryData = {
                name: inputName.trim(),
                category: Array.from(categorySet).join(', '),
                items: allItems,
                stock: stockValue,
                created_at,
                updated_at: '',
                last_add_stocks_at: '',
            };

            await addDoc(collection(db, 'packageInventory'), inventoryData);

            console.log(`✅ Created packageInventory: ${inputName.trim()} with stock ${stockValue}`);

            Alert.alert(
                'Success',
                `Group "${inputName.trim()}" added to Firebase with stock ${stockValue}!`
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
                            if (item.firebaseId) {
                                await deleteDoc(doc(db, 'packageInventory', item.firebaseId));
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

    // ============ OPEN TABLE DROPDOWNS ============
    const openTableItemsDropdown = (row: PackageInventory) => {
        setActiveTableRow(row);
        setTableItemsModalVisible(true);
    };

    const openTableCategoriesDropdown = (row: PackageInventory) => {
        setActiveCategoryRow(row);
        setTableCategoriesModalVisible(true);
    };

    const openRowDetails = (row: PackageInventory) => {
        setRowDetailsTarget(row);
        setRowDetailsModalVisible(true);
    };

    // ============ EDIT STOCKS ============
    const openEditStocksModal = (row: PackageInventory) => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can edit stocks.');
            return;
        }
        setEditTarget(row);
        setCurrentStocksInput(String(row.stock));
        setAddStocksInput('');
        setEditStocksModalVisible(true);
    };

    const closeEditStocksModal = () => {
        setEditStocksModalVisible(false);
        setEditTarget(null);
        setCurrentStocksInput('');
        setAddStocksInput('');
        setUpdatingStocks(false);
    };

    const computeNewTotal = () => {
        const base = currentStocksInput.trim() === ''
            ? (editTarget?.stock ?? 0)
            : (parseInt(currentStocksInput) || 0);
        const add = addStocksInput.trim() === ''
            ? 0
            : (parseInt(addStocksInput) || 0);
        return base + add;
    };

    const handleSaveStocks = async () => {
        if (!editTarget) return;

        const original = editTarget.stock;
        const hasCurrentInput = currentStocksInput.trim() !== '';
        const hasAddInput = addStocksInput.trim() !== '';

        if (!hasCurrentInput && !hasAddInput) {
            closeEditStocksModal();
            return;
        }

        let currentValue = original;
        if (hasCurrentInput) {
            const parsed = parseInt(currentStocksInput);
            if (isNaN(parsed) || parsed < 0) {
                Alert.alert('Error', 'Current Stocks must be a valid number (0 or greater).');
                return;
            }
            currentValue = parsed;
        }

        let addValue = 0;
        if (hasAddInput) {
            const parsed = parseInt(addStocksInput);
            if (isNaN(parsed) || parsed < 0) {
                Alert.alert('Error', 'Add Stocks must be a valid number (0 or greater).');
                return;
            }
            addValue = parsed;
        }

        const newTotal = currentValue + addValue;
        const nowIso = new Date().toISOString();

        setUpdatingStocks(true);
        try {
            if (editTarget.firebaseId) {
                const ref = doc(db, 'packageInventory', editTarget.firebaseId);
                const updatePayload: any = {
                    stock: newTotal,
                    updated_at: nowIso,
                };
                if (hasAddInput && addValue > 0) {
                    updatePayload.last_add_stocks_at = nowIso;
                }
                await updateDoc(ref, updatePayload);
            }

            setInventoryList(prev =>
                prev.map(x => {
                    if (x.id !== editTarget.id) return x;
                    const updated: PackageInventory = {
                        ...x,
                        stock: newTotal,
                        updated_at: nowIso,
                    };
                    if (hasAddInput && addValue > 0) {
                        updated.last_add_stocks_at = nowIso;
                    }
                    return updated;
                })
            );

            let msg = `Stocks updated to ${newTotal}. (synced to Firebase)`;
            if (hasCurrentInput && hasAddInput && addValue > 0) {
                msg = `Stocks updated: ${currentValue} (current) + ${addValue} (add) = ${newTotal}. (synced to Firebase)`;
            } else if (hasCurrentInput) {
                msg = `Current Stocks set to ${newTotal}. (synced to Firebase)`;
            } else if (hasAddInput) {
                msg = `Stocks updated: ${original} + ${addValue} = ${newTotal}. (synced to Firebase)`;
            }

            Alert.alert('Success', msg);

            closeEditStocksModal();
        } catch (e) {
            console.error(e);
            Alert.alert('Error', `Failed to update stocks: ${e instanceof Error ? e.message : 'Unknown'}`);
        } finally {
            setUpdatingStocks(false);
        }
    };

    // ============ ADD ITEMS (append to existing) ============
    const openAddItemsModal = (row: PackageInventory) => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can add items.');
            return;
        }
        setAddItemsTarget(row);
        setAddItemsCategory('');
        setAddItemsSelected([]);
        setAddItemsTempSelected([]);
        setAddItemsSavedGroups([]);
        setAddItemsPreviewVisible(false);
        setAddItemsModalVisible(true);
    };

    const closeAddItemsModal = () => {
        setAddItemsModalVisible(false);
        setAddItemsTarget(null);
        setAddItemsCategory('');
        setAddItemsSelected([]);
        setAddItemsTempSelected([]);
        setAddItemsSavedGroups([]);
        setAddItemsPreviewVisible(false);
        setAddItemsSaving(false);
    };

    const openAddItemsCategoryDropdown = () => {
        setAddItemsCategoryDropdownVisible(true);
    };

    const openAddItemsMultiSelect = () => {
        if (!addItemsCategory) {
            Alert.alert('Notice', 'Please select a category first');
            return;
        }
        setAddItemsTempSelected([...addItemsSelected]);
        setAddItemsItemDropdownVisible(true);
    };

    const toggleAddItemsTemp = (itemName: string) => {
        setAddItemsTempSelected(prev =>
            prev.includes(itemName)
                ? prev.filter(n => n !== itemName)
                : [...prev, itemName]
        );
    };

    const handleAddItemsProceed = () => {
        if (addItemsTempSelected.length === 0) {
            Alert.alert('Notice', 'Please select at least one item.');
            return;
        }
        setAddItemsSelected(addItemsTempSelected);
        setAddItemsItemDropdownVisible(false);
    };

    const handleAddItemsSaveGroup = () => {
        if (!addItemsCategory.trim()) {
            Alert.alert('Error', 'Please select a category.');
            return;
        }
        if (addItemsSelected.length === 0) {
            Alert.alert('Error', 'Please select at least one item.');
            return;
        }

        const exists = addItemsSavedGroups.some(
            g =>
                g.category.toLowerCase() === addItemsCategory.toLowerCase() &&
                g.items.map(i => i.name).join('|') === addItemsSelected.join('|')
        );
        if (exists) {
            Alert.alert('Notice', 'This category and item combination is already saved.');
            return;
        }

        const entry: SavedGroupEntry = {
            category: addItemsCategory,
            cancelled: false,
            items: addItemsSelected.map(n => ({ name: n, cancelled: false })),
        };

        setAddItemsSavedGroups(prev => [...prev, entry]);

        setAddItemsCategory('');
        setAddItemsSelected([]);
        setAddItemsTempSelected([]);
    };

    const toggleAddItemsCancelItem = (groupIndex: number, itemIndex: number) => {
        setAddItemsSavedGroups(prev =>
            prev.map((g, gi) => {
                if (gi !== groupIndex) return g;
                if (g.cancelled) return g;
                return {
                    ...g,
                    items: g.items.map((it, ii) =>
                        ii === itemIndex ? { ...it, cancelled: !it.cancelled } : it
                    ),
                };
            })
        );
    };

    const toggleAddItemsCancelCategory = (groupIndex: number) => {
        setAddItemsSavedGroups(prev =>
            prev.map((g, gi) => {
                if (gi !== groupIndex) return g;
                const newCancelled = !g.cancelled;
                return {
                    ...g,
                    cancelled: newCancelled,
                    items: g.items.map(it => ({ ...it, cancelled: newCancelled })),
                };
            })
        );
    };

    const handleAddItemsPreviewOk = () => {
        const cleaned: SavedGroupEntry[] = [];
        addItemsSavedGroups.forEach(g => {
            if (g.cancelled) return;
            const remainingItems = g.items.filter(it => !it.cancelled);
            if (remainingItems.length === 0) return;
            cleaned.push({
                category: g.category,
                cancelled: false,
                items: remainingItems.map(it => ({ name: it.name, cancelled: false })),
            });
        });
        setAddItemsSavedGroups(cleaned);
        setAddItemsPreviewVisible(false);
    };

    const handleAddItemsToExisting = async () => {
        if (!addItemsTarget) return;
        if (addItemsSavedGroups.length === 0) {
            Alert.alert('Error', 'Please save at least one category + item group first.');
            return;
        }

        const newItems: string[] = [];
        const newCategories: string[] = [];
        addItemsSavedGroups.forEach(g => {
            if (g.cancelled) return;
            newCategories.push(g.category);
            g.items.forEach(it => {
                if (!it.cancelled) newItems.push(it.name);
            });
        });

        if (newItems.length === 0) {
            Alert.alert('Error', 'All items are cancelled. Please keep at least one item.');
            return;
        }

        const existingCategories = splitCategories(addItemsTarget.category);
        const existingItems = addItemsTarget.items ?? [];

        const mergedCategories = Array.from(
            new Set([...existingCategories, ...newCategories])
        );
        const mergedItems = Array.from(
            new Set([...existingItems, ...newItems])
        );

        const nowIso = new Date().toISOString();

        setAddItemsSaving(true);
        try {
            if (addItemsTarget.firebaseId) {
                const ref = doc(db, 'packageInventory', addItemsTarget.firebaseId);
                await updateDoc(ref, {
                    category: mergedCategories.join(', '),
                    items: mergedItems,
                    updated_at: nowIso,
                });
            }

            setInventoryList(prev =>
                prev.map(x =>
                    x.id === addItemsTarget.id
                        ? {
                            ...x,
                            category: mergedCategories.join(', '),
                            items: mergedItems,
                            updated_at: nowIso,
                        }
                        : x
                )
            );

            Alert.alert(
                'Success',
                `Added ${newItems.length} item(s) to "${addItemsTarget.name}". (synced to Firebase)`
            );

            closeAddItemsModal();
        } catch (e) {
            console.error(e);
            Alert.alert('Error', `Failed to add items: ${e instanceof Error ? e.message : 'Unknown'}`);
        } finally {
            setAddItemsSaving(false);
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
                                                const hasMoreItems = row.items.length > 1;
                                                const categoryList = splitCategories(row.category);
                                                const firstCategory = categoryList[0] || 'N/A';
                                                const hasMoreCategories = categoryList.length > 1;
                                                return (
                                                    <TouchableOpacity
                                                        key={`${row.id}-${index}`}
                                                        style={styles.tableRow}
                                                        activeOpacity={0.7}
                                                        onPress={() => openRowDetails(row)}
                                                    >
                                                        <ThemedText style={[styles.cellText, styles.nameCell]}>
                                                            {row.name}
                                                        </ThemedText>

                                                        <ThemedView style={[styles.categoryCell, styles.categoryCellRow]}>
                                                            <ThemedText style={styles.cellText} numberOfLines={1}>
                                                                {firstCategory}
                                                            </ThemedText>
                                                            {hasMoreCategories && (
                                                                <TouchableOpacity
                                                                    style={styles.itemDropdownBtn}
                                                                    onPress={() => openTableCategoriesDropdown(row)}
                                                                >
                                                                    <Feather name="chevron-down" size={16} color="#874E3B" />
                                                                </TouchableOpacity>
                                                            )}
                                                        </ThemedView>

                                                        <ThemedView style={[styles.itemNameCell, styles.itemNameCellRow]}>
                                                            <ThemedText style={styles.cellText} numberOfLines={1}>
                                                                {firstItem}
                                                            </ThemedText>
                                                            {hasMoreItems && (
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
                                                                <TouchableOpacity
                                                                    style={styles.editButton}
                                                                    onPress={() => openEditStocksModal(row)}
                                                                >
                                                                    <Feather name="edit-2" size={16} color="#874E3B" />
                                                                </TouchableOpacity>
                                                                <TouchableOpacity
                                                                    style={styles.addItemsBtn}
                                                                    onPress={() => openAddItemsModal(row)}
                                                                >
                                                                    <Feather name="plus" size={16} color="#16A34A" />
                                                                </TouchableOpacity>
                                                                <TouchableOpacity
                                                                    style={styles.deleteButton}
                                                                    onPress={() => handleDeleteGroup(row)}
                                                                >
                                                                    <Feather name="trash-2" size={16} color="#DC2626" />
                                                                </TouchableOpacity>
                                                            </ThemedView>
                                                        )}
                                                    </TouchableOpacity>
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
                                                        <TouchableOpacity onPress={() => setSelectedItemNames(prev => prev.filter(n => n !== name))}>
                                                            <Feather name="x" size={14} color="#FFFEEA" />
                                                        </TouchableOpacity>
                                                    </ThemedView>
                                                ))}
                                            </ThemedView>
                                        )}
                                    </ThemedView>

                                    <ThemedView style={styles.saveRow}>
                                        <TouchableOpacity
                                            style={styles.previewButton}
                                            onPress={() => {
                                                if (savedGroups.length === 0) {
                                                    Alert.alert('Notice', 'No saved groups yet. Click "Save" first.');
                                                    return;
                                                }
                                                setPreviewModalVisible(true);
                                            }}
                                        >
                                            <Feather name="eye" size={16} color="#874E3B" />
                                            <ThemedText style={styles.previewButtonText}>Preview</ThemedText>
                                        </TouchableOpacity>

                                        <TouchableOpacity
                                            style={styles.saveGroupButton}
                                            onPress={handleSaveGroup}
                                        >
                                            <Feather name="save" size={16} color="#FFFEEA" />
                                            <ThemedText style={styles.saveGroupButtonText}>Save</ThemedText>
                                        </TouchableOpacity>
                                    </ThemedView>

                                    {savedGroups.length > 0 && (
                                        <ThemedView style={styles.savedListContainer}>
                                            <ThemedText style={styles.savedListTitle}>
                                                Saved Groups ({savedGroups.length}):
                                            </ThemedText>
                                            {savedGroups.map((g, gi) => (
                                                <ThemedView key={`${g.category}-${gi}`} style={styles.savedListItem}>
                                                    <Feather
                                                        name={g.cancelled ? 'x-circle' : 'check-circle'}
                                                        size={14}
                                                        color={g.cancelled ? '#DC2626' : '#16A34A'}
                                                    />
                                                    <ThemedText
                                                        style={[
                                                            styles.savedListItemText,
                                                            g.cancelled && styles.savedListItemTextCancelled,
                                                        ]}
                                                    >
                                                        {g.category} — {g.items.filter(i => !i.cancelled).length} item(s)
                                                    </ThemedText>
                                                </ThemedView>
                                            ))}
                                        </ThemedView>
                                    )}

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

                {/* ============ PREVIEW MODAL (ADD NEW) ============ */}
                <Modal
                    visible={previewModalVisible}
                    animationType="slide"
                    transparent={true}
                    onRequestClose={handlePreviewOk}
                >
                    <ThemedView style={styles.modalOverlay}>
                        <ThemedView style={styles.modalContainer}>
                            <ThemedView style={styles.modalHeader}>
                                <ThemedText style={styles.modalTitle}>
                                    Preview — {inputName || 'No Name'}
                                </ThemedText>
                                <TouchableOpacity style={styles.closeButton} onPress={handlePreviewOk}>
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            <ScrollView style={styles.modalContentScroll}>
                                <ThemedView style={styles.modalContent}>
                                    {savedGroups.length === 0 ? (
                                        <ThemedView style={styles.emptyContainer}>
                                            <Feather name="inbox" size={48} color="#D1C4B0" />
                                            <ThemedText>No saved groups yet</ThemedText>
                                        </ThemedView>
                                    ) : (
                                        savedGroups.map((g, gi) => (
                                            <ThemedView
                                                key={`${g.category}-${gi}`}
                                                style={[
                                                    styles.previewGroupBox,
                                                    g.cancelled && styles.previewGroupBoxCancelled,
                                                ]}
                                            >
                                                <ThemedView style={styles.previewGroupHeader}>
                                                    <ThemedText style={styles.previewGroupLabel}>Category:</ThemedText>
                                                    <ThemedText
                                                        style={[
                                                            styles.previewGroupValue,
                                                            g.cancelled && styles.previewItemCancelled,
                                                        ]}
                                                    >
                                                        {g.category}
                                                    </ThemedText>
                                                    <TouchableOpacity
                                                        style={styles.previewCancelBtn}
                                                        onPress={() => toggleCancelSavedCategory(gi)}
                                                    >
                                                        <Feather
                                                            name={g.cancelled ? 'rotate-ccw' : 'x'}
                                                            size={14}
                                                            color={g.cancelled ? '#16A34A' : '#DC2626'}
                                                        />
                                                    </TouchableOpacity>
                                                </ThemedView>

                                                <ThemedText style={styles.previewItemHeader}>Item Name:</ThemedText>
                                                {g.items.map((it, ii) => (
                                                    <ThemedView key={`${it.name}-${ii}`} style={styles.previewItemRow}>
                                                        <ThemedText
                                                            style={[
                                                                styles.previewItemText,
                                                                it.cancelled && styles.previewItemCancelled,
                                                            ]}
                                                        >
                                                            {it.name}
                                                        </ThemedText>
                                                        <TouchableOpacity
                                                            style={styles.previewCancelBtn}
                                                            onPress={() => toggleCancelSavedItem(gi, ii)}
                                                            disabled={g.cancelled}
                                                        >
                                                            <Feather
                                                                name={it.cancelled ? 'rotate-ccw' : 'x'}
                                                                size={14}
                                                                color={it.cancelled ? '#16A34A' : '#DC2626'}
                                                            />
                                                        </TouchableOpacity>
                                                    </ThemedView>
                                                ))}
                                            </ThemedView>
                                        ))
                                    )}
                                </ThemedView>
                            </ScrollView>

                            <ThemedView style={styles.modalActions}>
                                <TouchableOpacity
                                    style={styles.okButton}
                                    onPress={handlePreviewOk}
                                >
                                    <ThemedText style={styles.okButtonText}>OK</ThemedText>
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ThemedView>
                </Modal>

                {/* ============ CATEGORY DROPDOWN (ADD NEW) ============ */}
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

                {/* ============ ITEM MULTI-SELECT (ADD NEW) ============ */}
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

                {/* ============ TABLE ITEMS DROPDOWN (3 ITEMS + ...) ============ */}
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
                                    {activeTableRow?.name} — Items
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
                                ) : (() => {
                                    // ✅ Show first 3 items only, then "..."
                                    const allItems = activeTableRow?.items ?? [];
                                    const preview = allItems.slice(0, 3);
                                    const hasMore = allItems.length > 3;
                                    return (
                                        <ThemedView style={styles.tableItemsSummaryBox}>
                                            <ThemedText style={styles.tableItemsSummaryText}>
                                                {preview.join(', ')}{hasMore ? '...' : ''}
                                            </ThemedText>
                                        </ThemedView>
                                    );
                                })()}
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

                {/* ============ TABLE CATEGORIES DROPDOWN ============ */}
                <Modal
                    visible={tableCategoriesModalVisible}
                    transparent={true}
                    animationType="fade"
                    onRequestClose={() => {
                        setTableCategoriesModalVisible(false);
                        setActiveCategoryRow(null);
                    }}
                >
                    <TouchableOpacity
                        style={styles.modalOverlay}
                        activeOpacity={1}
                        onPress={() => {
                            setTableCategoriesModalVisible(false);
                            setActiveCategoryRow(null);
                        }}
                    >
                        <ThemedView style={styles.dropdownContainer}>
                            <ThemedView style={styles.dropdownHeader}>
                                <ThemedText style={styles.dropdownTitle}>
                                    {activeCategoryRow?.name} — Categories
                                </ThemedText>
                                <TouchableOpacity onPress={() => {
                                    setTableCategoriesModalVisible(false);
                                    setActiveCategoryRow(null);
                                }}>
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            <ScrollView style={styles.dropdownScrollView}>
                                {splitCategories(activeCategoryRow?.category ?? '').length === 0 ? (
                                    <ThemedView style={styles.emptyDropdown}>
                                        <ThemedText>No categories</ThemedText>
                                    </ThemedView>
                                ) : (
                                    splitCategories(activeCategoryRow?.category ?? '').map((cat, idx) => (
                                        <ThemedView key={`${cat}-${idx}`} style={styles.tableItemsRow}>
                                            <ThemedText style={styles.tableItemsName}>
                                                {cat}
                                            </ThemedText>
                                        </ThemedView>
                                    ))
                                )}
                            </ScrollView>
                        </ThemedView>
                    </TouchableOpacity>
                </Modal>

                {/* ============ ROW DETAILS MODAL ============ */}
                <Modal
                    visible={rowDetailsModalVisible}
                    animationType="slide"
                    transparent={true}
                    onRequestClose={() => {
                        setRowDetailsModalVisible(false);
                        setRowDetailsTarget(null);
                    }}
                >
                    <ThemedView style={styles.modalOverlay}>
                        <ThemedView style={styles.modalContainer}>
                            <ThemedView style={styles.modalHeader}>
                                <ThemedText style={styles.modalTitle}>
                                    {rowDetailsTarget?.name}
                                </ThemedText>
                                <TouchableOpacity
                                    style={styles.closeButton}
                                    onPress={() => {
                                        setRowDetailsModalVisible(false);
                                        setRowDetailsTarget(null);
                                    }}
                                >
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            <ScrollView style={styles.modalContentScroll}>
                                <ThemedView style={styles.modalContent}>
                                    <ThemedView style={styles.detailRow}>
                                        <ThemedText style={styles.detailLabel}>Category:</ThemedText>
                                        <ThemedText style={styles.detailValue}>
                                            {rowDetailsTarget?.category || '—'}
                                        </ThemedText>
                                    </ThemedView>

                                    <ThemedView style={styles.detailRow}>
                                        <ThemedText style={styles.detailLabel}>Items:</ThemedText>
                                        <ThemedText style={styles.detailValue}>
                                            {rowDetailsTarget?.items.join(', ') || '—'}
                                        </ThemedText>
                                    </ThemedView>

                                    <ThemedView style={styles.detailRow}>
                                        <ThemedText style={styles.detailLabel}>Stocks:</ThemedText>
                                        <ThemedText style={[styles.detailValue, { color: '#874E3B', fontWeight: 'bold' }]}>
                                            {rowDetailsTarget?.stock ?? 0}
                                        </ThemedText>
                                    </ThemedView>

                                    <ThemedView style={styles.detailsDivider} />

                                    <ThemedView style={styles.detailDateRow}>
                                        <Feather name="calendar" size={16} color="#874E3B" />
                                        <ThemedView style={styles.detailDateContent}>
                                            <ThemedText style={styles.detailDateLabel}>Date Created</ThemedText>
                                            <ThemedText style={styles.detailDateValue}>
                                                {formatDate(rowDetailsTarget?.created_at)}
                                            </ThemedText>
                                        </ThemedView>
                                    </ThemedView>

                                    <ThemedView style={styles.detailDateRow}>
                                        <Feather name="edit-3" size={16} color="#874E3B" />
                                        <ThemedView style={styles.detailDateContent}>
                                            <ThemedText style={styles.detailDateLabel}>Last Updated (Current Stocks)</ThemedText>
                                            <ThemedText style={styles.detailDateValue}>
                                                {formatDate(rowDetailsTarget?.updated_at)}
                                            </ThemedText>
                                        </ThemedView>
                                    </ThemedView>

                                    <ThemedView style={styles.detailDateRow}>
                                        <Feather name="plus-circle" size={16} color="#874E3B" />
                                        <ThemedView style={styles.detailDateContent}>
                                            <ThemedText style={styles.detailDateLabel}>Last Add Stocks</ThemedText>
                                            <ThemedText style={styles.detailDateValue}>
                                                {formatDate(rowDetailsTarget?.last_add_stocks_at)}
                                            </ThemedText>
                                        </ThemedView>
                                    </ThemedView>
                                </ThemedView>
                            </ScrollView>

                            <ThemedView style={styles.modalActions}>
                                <TouchableOpacity
                                    style={styles.okButton}
                                    onPress={() => {
                                        setRowDetailsModalVisible(false);
                                        setRowDetailsTarget(null);
                                    }}
                                >
                                    <ThemedText style={styles.okButtonText}>Close</ThemedText>
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ThemedView>
                </Modal>

                {/* ============ EDIT STOCKS MODAL ============ */}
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

                                    <ThemedView style={styles.inputContainer}>
                                        <ThemedText style={styles.inputLabel}>Current Stocks:</ThemedText>
                                        <TextInput
                                            style={styles.textInput}
                                            value={currentStocksInput}
                                            onChangeText={(t) => setCurrentStocksInput(t.replace(/[^0-9]/g, ''))}
                                            keyboardType="numeric"
                                            placeholder="Enter current stocks"
                                            placeholderTextColor="#9CA3AF"
                                        />
                                    </ThemedView>

                                    <ThemedView style={styles.inputContainer}>
                                        <ThemedText style={styles.inputLabel}>Add Stocks (optional):</ThemedText>
                                        <TextInput
                                            style={styles.textInput}
                                            value={addStocksInput}
                                            onChangeText={(t) => setAddStocksInput(t.replace(/[^0-9]/g, ''))}
                                            keyboardType="numeric"
                                            placeholder="Enter amount to add"
                                            placeholderTextColor="#9CA3AF"
                                        />
                                    </ThemedView>

                                    <ThemedView style={styles.previewTotalBox}>
                                        <ThemedText style={styles.previewTotalLabel}>New Total:</ThemedText>
                                        <ThemedText style={styles.previewTotalValue}>
                                            {computeNewTotal()}
                                        </ThemedText>
                                    </ThemedView>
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

                {/* ============ ADD ITEMS MODAL (append to existing) ============ */}
                <Modal
                    visible={addItemsModalVisible}
                    animationType="slide"
                    transparent={true}
                    onRequestClose={closeAddItemsModal}
                >
                    <ThemedView style={styles.modalOverlay}>
                        <ThemedView style={styles.modalContainer}>
                            <ThemedView style={styles.modalHeader}>
                                <ThemedText style={styles.modalTitle}>
                                    Add Items — {addItemsTarget?.name}
                                </ThemedText>
                                <TouchableOpacity style={styles.closeButton} onPress={closeAddItemsModal}>
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            <ScrollView style={styles.modalContentScroll} keyboardShouldPersistTaps="handled">
                                <ThemedView style={styles.modalContent}>
                                    <ThemedView style={styles.editStockInfoRow}>
                                        <ThemedText style={styles.editStockInfoLabel}>Existing Category:</ThemedText>
                                        <ThemedText style={styles.editStockInfoValue}>
                                            {addItemsTarget?.category || '—'}
                                        </ThemedText>
                                    </ThemedView>
                                    <ThemedView style={styles.editStockInfoRow}>
                                        <ThemedText style={styles.editStockInfoLabel}>Existing Items:</ThemedText>
                                        <ThemedText style={styles.editStockInfoValue} numberOfLines={2}>
                                            {addItemsTarget?.items.join(', ') || '—'}
                                        </ThemedText>
                                    </ThemedView>

                                    <ThemedView style={styles.detailsDivider} />

                                    <ThemedView style={styles.inputContainer}>
                                        <ThemedText style={styles.inputLabel}>Category:</ThemedText>
                                        <TouchableOpacity
                                            style={styles.dropdownButton}
                                            onPress={openAddItemsCategoryDropdown}
                                        >
                                            <ThemedText style={addItemsCategory ? styles.dropdownSelectedText : styles.dropdownPlaceholderText}>
                                                {addItemsCategory || 'Select Category'}
                                            </ThemedText>
                                            <Feather name="chevron-down" size={20} color="#874E3B" />
                                        </TouchableOpacity>
                                    </ThemedView>

                                    <ThemedView style={styles.inputContainer}>
                                        <ThemedText style={styles.inputLabel}>Item Name:</ThemedText>
                                        <TouchableOpacity
                                            style={[styles.dropdownButton, !addItemsCategory && styles.dropdownDisabled]}
                                            onPress={openAddItemsMultiSelect}
                                        >
                                            <ThemedText
                                                style={addItemsSelected.length > 0 ? styles.dropdownSelectedText : styles.dropdownPlaceholderText}
                                                numberOfLines={1}
                                            >
                                                {addItemsSelected.length > 0
                                                    ? `${addItemsSelected.length} item(s) selected`
                                                    : (addItemsCategory ? 'Select Item(s)' : 'Select category first')}
                                            </ThemedText>
                                            <Feather
                                                name="chevron-down"
                                                size={20}
                                                color={addItemsCategory ? "#874E3B" : "#9CA3AF"}
                                            />
                                        </TouchableOpacity>

                                        {addItemsSelected.length > 0 && (
                                            <ThemedView style={styles.chipsContainer}>
                                                {addItemsSelected.map(name => (
                                                    <ThemedView key={name} style={styles.chip}>
                                                        <ThemedText style={styles.chipText}>{name}</ThemedText>
                                                        <TouchableOpacity onPress={() => setAddItemsSelected(prev => prev.filter(n => n !== name))}>
                                                            <Feather name="x" size={14} color="#FFFEEA" />
                                                        </TouchableOpacity>
                                                    </ThemedView>
                                                ))}
                                            </ThemedView>
                                        )}
                                    </ThemedView>

                                    <ThemedView style={styles.saveRow}>
                                        <TouchableOpacity
                                            style={styles.previewButton}
                                            onPress={() => {
                                                if (addItemsSavedGroups.length === 0) {
                                                    Alert.alert('Notice', 'No saved groups yet. Click "Save" first.');
                                                    return;
                                                }
                                                setAddItemsPreviewVisible(true);
                                            }}
                                        >
                                            <Feather name="eye" size={16} color="#874E3B" />
                                            <ThemedText style={styles.previewButtonText}>Preview</ThemedText>
                                        </TouchableOpacity>

                                        <TouchableOpacity
                                            style={styles.saveGroupButton}
                                            onPress={handleAddItemsSaveGroup}
                                        >
                                            <Feather name="save" size={16} color="#FFFEEA" />
                                            <ThemedText style={styles.saveGroupButtonText}>Save</ThemedText>
                                        </TouchableOpacity>
                                    </ThemedView>

                                    {addItemsSavedGroups.length > 0 && (
                                        <ThemedView style={styles.savedListContainer}>
                                            <ThemedText style={styles.savedListTitle}>
                                                Saved Groups ({addItemsSavedGroups.length}):
                                            </ThemedText>
                                            {addItemsSavedGroups.map((g, gi) => (
                                                <ThemedView key={`${g.category}-${gi}`} style={styles.savedListItem}>
                                                    <Feather
                                                        name={g.cancelled ? 'x-circle' : 'check-circle'}
                                                        size={14}
                                                        color={g.cancelled ? '#DC2626' : '#16A34A'}
                                                    />
                                                    <ThemedText
                                                        style={[
                                                            styles.savedListItemText,
                                                            g.cancelled && styles.savedListItemTextCancelled,
                                                        ]}
                                                    >
                                                        {g.category} — {g.items.filter(i => !i.cancelled).length} item(s)
                                                    </ThemedText>
                                                </ThemedView>
                                            ))}
                                        </ThemedView>
                                    )}
                                </ThemedView>
                            </ScrollView>

                            <ThemedView style={styles.modalActions}>
                                <TouchableOpacity
                                    style={styles.cancelModalButton}
                                    onPress={closeAddItemsModal}
                                    disabled={addItemsSaving}
                                >
                                    <ThemedText style={styles.cancelModalButtonText}>Cancel</ThemedText>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.saveModalButton}
                                    onPress={handleAddItemsToExisting}
                                    disabled={addItemsSaving}
                                >
                                    {addItemsSaving ? (
                                        <ActivityIndicator size="small" color="#FFFEEA" />
                                    ) : (
                                        <ThemedText style={styles.saveModalButtonText}>Add</ThemedText>
                                    )}
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ThemedView>
                </Modal>

                {/* ============ ADD ITEMS PREVIEW MODAL ============ */}
                <Modal
                    visible={addItemsPreviewVisible}
                    animationType="slide"
                    transparent={true}
                    onRequestClose={handleAddItemsPreviewOk}
                >
                    <ThemedView style={styles.modalOverlay}>
                        <ThemedView style={styles.modalContainer}>
                            <ThemedView style={styles.modalHeader}>
                                <ThemedText style={styles.modalTitle}>
                                    Preview — {addItemsTarget?.name}
                                </ThemedText>
                                <TouchableOpacity style={styles.closeButton} onPress={handleAddItemsPreviewOk}>
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            <ScrollView style={styles.modalContentScroll}>
                                <ThemedView style={styles.modalContent}>
                                    {addItemsSavedGroups.length === 0 ? (
                                        <ThemedView style={styles.emptyContainer}>
                                            <Feather name="inbox" size={48} color="#D1C4B0" />
                                            <ThemedText>No saved groups yet</ThemedText>
                                        </ThemedView>
                                    ) : (
                                        addItemsSavedGroups.map((g, gi) => (
                                            <ThemedView
                                                key={`${g.category}-${gi}`}
                                                style={[
                                                    styles.previewGroupBox,
                                                    g.cancelled && styles.previewGroupBoxCancelled,
                                                ]}
                                            >
                                                <ThemedView style={styles.previewGroupHeader}>
                                                    <ThemedText style={styles.previewGroupLabel}>Category:</ThemedText>
                                                    <ThemedText
                                                        style={[
                                                            styles.previewGroupValue,
                                                            g.cancelled && styles.previewItemCancelled,
                                                        ]}
                                                    >
                                                        {g.category}
                                                    </ThemedText>
                                                    <TouchableOpacity
                                                        style={styles.previewCancelBtn}
                                                        onPress={() => toggleAddItemsCancelCategory(gi)}
                                                    >
                                                        <Feather
                                                            name={g.cancelled ? 'rotate-ccw' : 'x'}
                                                            size={14}
                                                            color={g.cancelled ? '#16A34A' : '#DC2626'}
                                                        />
                                                    </TouchableOpacity>
                                                </ThemedView>

                                                <ThemedText style={styles.previewItemHeader}>Item Name:</ThemedText>
                                                {g.items.map((it, ii) => (
                                                    <ThemedView key={`${it.name}-${ii}`} style={styles.previewItemRow}>
                                                        <ThemedText
                                                            style={[
                                                                styles.previewItemText,
                                                                it.cancelled && styles.previewItemCancelled,
                                                            ]}
                                                        >
                                                            {it.name}
                                                        </ThemedText>
                                                        <TouchableOpacity
                                                            style={styles.previewCancelBtn}
                                                            onPress={() => toggleAddItemsCancelItem(gi, ii)}
                                                            disabled={g.cancelled}
                                                        >
                                                            <Feather
                                                                name={it.cancelled ? 'rotate-ccw' : 'x'}
                                                                size={14}
                                                                color={it.cancelled ? '#16A34A' : '#DC2626'}
                                                            />
                                                        </TouchableOpacity>
                                                    </ThemedView>
                                                ))}
                                            </ThemedView>
                                        ))
                                    )}
                                </ThemedView>
                            </ScrollView>

                            <ThemedView style={styles.modalActions}>
                                <TouchableOpacity
                                    style={styles.okButton}
                                    onPress={handleAddItemsPreviewOk}
                                >
                                    <ThemedText style={styles.okButtonText}>OK</ThemedText>
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ThemedView>
                </Modal>

                {/* ============ ADD ITEMS CATEGORY DROPDOWN ============ */}
                <Modal
                    visible={addItemsCategoryDropdownVisible}
                    transparent={true}
                    animationType="fade"
                    onRequestClose={() => setAddItemsCategoryDropdownVisible(false)}
                >
                    <TouchableOpacity
                        style={styles.modalOverlay}
                        activeOpacity={1}
                        onPress={() => setAddItemsCategoryDropdownVisible(false)}
                    >
                        <ThemedView style={styles.dropdownContainer}>
                            <ThemedView style={styles.dropdownHeader}>
                                <ThemedText style={styles.dropdownTitle}>Select Category</ThemedText>
                                <TouchableOpacity onPress={() => setAddItemsCategoryDropdownVisible(false)}>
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
                                                addItemsCategory === cat.name && styles.dropdownOptionSelected
                                            ]}
                                            onPress={() => {
                                                setAddItemsCategory(cat.name);
                                                setAddItemsSelected([]);
                                                setAddItemsCategoryDropdownVisible(false);
                                            }}
                                        >
                                            <ThemedText style={[
                                                styles.dropdownOptionText,
                                                addItemsCategory === cat.name && styles.dropdownOptionTextSelected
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

                {/* ============ ADD ITEMS MULTI-SELECT ============ */}
                <Modal
                    visible={addItemsItemDropdownVisible}
                    transparent={true}
                    animationType="fade"
                    onRequestClose={() => setAddItemsItemDropdownVisible(false)}
                >
                    <ThemedView style={styles.modalOverlay}>
                        <ThemedView style={styles.dropdownContainer}>
                            <ThemedView style={styles.dropdownHeader}>
                                <ThemedText style={styles.dropdownTitle}>
                                    Select Items ({addItemsCategory})
                                </ThemedText>
                                <TouchableOpacity onPress={() => setAddItemsItemDropdownVisible(false)}>
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            {getAddItemsFilteredItems().length > 0 && (
                                <TouchableOpacity
                                    style={styles.selectAllRow}
                                    onPress={() => {
                                        const allNames = getAddItemsFilteredItems().map(i => i.name);
                                        if (addItemsTempSelected.length === allNames.length) {
                                            setAddItemsTempSelected([]);
                                        } else {
                                            setAddItemsTempSelected(allNames);
                                        }
                                    }}
                                >
                                    <Feather
                                        name={addItemsTempSelected.length === getAddItemsFilteredItems().length ? 'check-square' : 'square'}
                                        size={18}
                                        color="#874E3B"
                                    />
                                    <ThemedText style={styles.selectAllText}>Select All</ThemedText>
                                </TouchableOpacity>
                            )}

                            <ScrollView style={styles.dropdownScrollView}>
                                {getAddItemsFilteredItems().length === 0 ? (
                                    <ThemedView style={styles.emptyDropdown}>
                                        <ThemedText>No items in this category</ThemedText>
                                    </ThemedView>
                                ) : (
                                    getAddItemsFilteredItems().map((item) => {
                                        const checked = addItemsTempSelected.includes(item.name);
                                        return (
                                            <TouchableOpacity
                                                key={item.id}
                                                style={[
                                                    styles.multiSelectOption,
                                                    checked && styles.multiSelectOptionSelected
                                                ]}
                                                onPress={() => toggleAddItemsTemp(item.name)}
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
                                    {addItemsTempSelected.length} selected
                                </ThemedText>
                                <TouchableOpacity
                                    style={styles.proceedButton}
                                    onPress={handleAddItemsProceed}
                                >
                                    <ThemedText style={styles.proceedButtonText}>Proceed</ThemedText>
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
    tableBodyScroll: { maxHeight: 800 },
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
    actionsHeader: { width: 170, textAlign: 'center' },

    categoryCell: { width: 180, textAlign: 'center', fontWeight: '700', color: '#874E3B' },
    categoryCellRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingRight: 8,
        backgroundColor: '#F5E6D3',
        paddingLeft: 8,
        borderRadius: 4,
    },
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
        width: 170, flexDirection: 'row',
        justifyContent: 'center', alignItems: 'center',
        gap: 8, backgroundColor: 'transparent',
    },
    editButton: {
        width: 32, height: 32, borderRadius: 6,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#874E3B',
    },
    addItemsBtn: {
        width: 32, height: 32, borderRadius: 6,
        backgroundColor: '#DCFCE7',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#16A34A',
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

    saveRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: 16,
        gap: 12,
        backgroundColor: 'transparent',
    },
    previewButton: {
        flexDirection: 'row', alignItems: 'center',
        gap: 6,
        paddingHorizontal: 16, paddingVertical: 10,
        borderRadius: 8, backgroundColor: '#F5E6D3',
        borderWidth: 1, borderColor: '#874E3B',
        flex: 1, justifyContent: 'center',
    },
    previewButtonText: { color: '#874E3B', fontWeight: 'bold', fontSize: 14 },
    saveGroupButton: {
        flexDirection: 'row', alignItems: 'center',
        gap: 6,
        paddingHorizontal: 16, paddingVertical: 10,
        borderRadius: 8, backgroundColor: '#874E3B',
        flex: 1, justifyContent: 'center',
    },
    saveGroupButtonText: { color: '#FFFEEA', fontWeight: 'bold', fontSize: 14 },

    savedListContainer: {
        marginTop: 16,
        padding: 12,
        backgroundColor: '#F0FDF4',
        borderWidth: 1, borderColor: '#16A34A',
        borderRadius: 8,
    },
    savedListTitle: {
        fontSize: 13, fontWeight: '700',
        color: '#166534', marginBottom: 8,
    },
    savedListItem: {
        flexDirection: 'row', alignItems: 'center',
        gap: 8, paddingVertical: 4,
        backgroundColor: 'transparent',
    },
    savedListItemText: {
        fontSize: 13, color: '#166534', fontWeight: '500',
    },
    savedListItemTextCancelled: {
        textDecorationLine: 'line-through',
        color: '#9CA3AF',
        fontStyle: 'italic',
    },

    previewGroupBox: {
        marginBottom: 16,
        padding: 12,
        backgroundColor: '#FFFEEA',
        borderWidth: 1, borderColor: '#854442',
        borderRadius: 8,
    },
    previewGroupBoxCancelled: {
        backgroundColor: '#F3F4F6',
        borderColor: '#9CA3AF',
        opacity: 0.85,
    },
    previewGroupHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 8,
        backgroundColor: 'transparent',
    },
    previewGroupLabel: {
        width: 90, fontSize: 13,
        fontWeight: '700', color: '#5A3921',
    },
    previewGroupValue: {
        flex: 1, fontSize: 13,
        fontWeight: '600', color: '#874E3B',
    },
    previewItemHeader: {
        fontSize: 13, fontWeight: '700',
        color: '#5A3921', marginBottom: 6,
    },
    previewItemRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 8,
        paddingHorizontal: 8,
        backgroundColor: '#F5E6D3',
        borderRadius: 6,
        marginBottom: 4,
    },
    previewItemText: {
        fontSize: 14, color: '#5A3921', fontWeight: '500',
        flex: 1,
    },
    previewItemCancelled: {
        textDecorationLine: 'line-through',
        color: '#9CA3AF',
        fontStyle: 'italic',
    },
    previewCancelBtn: {
        width: 28, height: 28, borderRadius: 14,
        backgroundColor: '#FFFEEA',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#854442',
        marginLeft: 8,
    },

    okButton: {
        flex: 1,
        backgroundColor: '#874E3B',
        paddingVertical: 12,
        borderRadius: 6, alignItems: 'center',
    },
    okButtonText: { color: '#FFFEEA', fontSize: 14, fontWeight: 'bold' },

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
    dropdownScrollView: { maxHeight: 360 },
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
    tableItemsSummaryBox: {
        padding: 16,
        backgroundColor: '#F5E6D3',
        margin: 12,
        borderRadius: 8,
    },
    tableItemsSummaryText: {
        fontSize: 14,
        color: '#5A3921',
        fontWeight: '500',
        lineHeight: 22,
    },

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

    detailRow: {
        flexDirection: 'row',
        marginBottom: 10,
        backgroundColor: 'transparent',
    },
    detailLabel: {
        width: 90,
        fontSize: 14,
        fontWeight: '700',
        color: '#5A3921',
    },
    detailValue: {
        flex: 1,
        fontSize: 14,
        color: '#874E3B',
        fontWeight: '500',
    },
    detailsDivider: {
        height: 1,
        backgroundColor: '#D9D8C2',
        marginVertical: 12,
    },
    detailDateRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        paddingVertical: 10,
        paddingHorizontal: 10,
        backgroundColor: '#F5E6D3',
        borderRadius: 6,
        marginBottom: 8,
        gap: 10,
    },
    detailDateContent: {
        flex: 1,
        backgroundColor: 'transparent',
    },
    detailDateLabel: {
        fontSize: 12,
        fontWeight: '700',
        color: '#5A3921',
        marginBottom: 2,
    },
    detailDateValue: {
        fontSize: 13,
        color: '#874E3B',
        fontWeight: '500',
    },
});