// app/(tabs)/items.tsx
import { useState, useEffect } from 'react';
import { StyleSheet, ScrollView, TextInput, TouchableOpacity, ImageBackground, Alert, Modal, ActivityIndicator, Platform } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Feather } from "@expo/vector-icons";
import Navbar from '@/components/Navbar';
import { router, useLocalSearchParams } from 'expo-router';
import { NetworkScanner } from '@/lib/network-scanner';
import { useFocusEffect } from '@react-navigation/native';
import React from 'react';
import { OfflineSyncService } from '@/lib/offline-sync';
import {
    getFirestore,
    collection,
    getDocs,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    query,
    where,
    orderBy
} from 'firebase/firestore';
import { app } from '@/lib/firebase-config';
import BleManager from 'react-native-ble-manager';

interface MenuItem {
    id: string;
    code: string;
    name: string;
    price: number;
    category: string;
    stocks: number;
    sales: number;
    status: boolean;
    description?: string;
    image?: string;
    isOffline?: boolean;
    firebaseId?: string;
}

interface Category {
    id: string;
    name: string;
    icon?: string;
    items_count: number;
    created_on: string;
    isOffline?: boolean;
    firebaseId?: string;
}

interface CupItem {
    id: string;
    name: string;
    stocks: number;
    size?: string;
    status?: boolean;
    isOffline?: boolean;
    firebaseId?: string;
}

interface PendingItem {
    id: string;
    type: 'CREATE_ITEM' | 'UPDATE_ITEM' | 'DELETE_ITEM' | 'CREATE_CATEGORY' | 'UPDATE_CATEGORY' | 'DELETE_CATEGORY' | 'CREATE_CUP' | 'UPDATE_CUP' | 'DELETE_CUP';
    data: any;
    timestamp: number;
    retryCount: number;
    serverId?: string;
}

interface User {
    id: string;
    username: string;
    role: 'user' | 'admin';
    name: string;
    firebaseUID?: string;
}

interface BluetoothConnection {
    connected: boolean;
    deviceName: string;
    peripheralId: string;
    serviceId: string;
    connectedAt: string | null;
}

export default function ItemsScreen() {
    const params = useLocalSearchParams();
    const [searchQuery, setSearchQuery] = useState('');
    const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [cupItems, setCupItems] = useState<CupItem[]>([]);
    const [activeSidebar, setActiveSidebar] = useState<'food-items' | 'categories' | 'cups'>('food-items');
    const [currentPage, setCurrentPage] = useState(1);
    const [loading, setLoading] = useState(false);
    const [cupsLoading, setCupsLoading] = useState(false);
    const [categoriesLoading, setCategoriesLoading] = useState(false);
    const [isOnlineMode, setIsOnlineMode] = useState<boolean>(false);
    const [currentUser, setCurrentUser] = useState<User | null>(null);
    const [userRole, setUserRole] = useState<'user' | 'admin'>('user');

    // Bluetooth states for printing
    const [isBluetoothConnected, setIsBluetoothConnected] = useState<boolean>(false);
    const [bluetoothDeviceName, setBluetoothDeviceName] = useState<string>('');
    const [bluetoothConnection, setBluetoothConnection] = useState<BluetoothConnection | null>(null);
    const [isPrinting, setIsPrinting] = useState(false);

    // Preview Modal state
    const [previewModalVisible, setPreviewModalVisible] = useState(false);
    const [previewContent, setPreviewContent] = useState<string>('');

    // Modal states
    const [editStocksModal, setEditStocksModal] = useState(false);
    const [selectedCup, setSelectedCup] = useState<CupItem | null>(null);
    const [newStocks, setNewStocks] = useState('');

    // Category Modal states
    const [categoryModalVisible, setCategoryModalVisible] = useState(false);
    const [editingCategory, setEditingCategory] = useState<Category | null>(null);
    const [categoryName, setCategoryName] = useState('');
    const [categoryIcon, setCategoryIcon] = useState('folder');
    const [savingCategory, setSavingCategory] = useState(false);

    // Item Edit Modal states
    const [editItemModal, setEditItemModal] = useState(false);
    const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
    const [editItemStocks, setEditItemStocks] = useState('');
    const [editItemPrice, setEditItemPrice] = useState('');
    const [editItemCategory, setEditItemCategory] = useState('');
    const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);

    // Cup Modal states
    const [cupModalVisible, setCupModalVisible] = useState(false);
    const [editingCup, setEditingCup] = useState<CupItem | null>(null);
    const [cupName, setCupName] = useState('');
    const [cupSize, setCupSize] = useState('');
    const [cupStocks, setCupStocks] = useState('');

    const itemsPerPage = 10;
    const db = getFirestore(app);

    // Listen for sidebar sub-menu changes from router params
    useEffect(() => {
        if (params.subMenu) {
            const subMenu = params.subMenu as 'food-items' | 'categories' | 'cups';
            if (subMenu === 'food-items' || subMenu === 'categories' || subMenu === 'cups') {
                setActiveSidebar(subMenu);
            }
        }
    }, [params.subMenu]);

    // Load current user data
    useEffect(() => {
        const loadCurrentUser = async () => {
            try {
                const syncService = OfflineSyncService.getInstance();
                const userData = await syncService.getItem('currentUser');
                if (userData) {
                    const user = JSON.parse(userData);
                    setCurrentUser(user);
                    setUserRole(user.role || 'user');
                }
            } catch (error) {
                console.error('Error loading user data:', error);
            }
        };

        loadCurrentUser();
    }, []);

    // Check Bluetooth connection status
    useEffect(() => {
        const checkBluetoothConnection = async () => {
            try {
                const syncService = OfflineSyncService.getInstance();
                const bluetoothInfo = await syncService.getItem('bluetoothConnection');

                if (bluetoothInfo) {
                    const connectionData: BluetoothConnection = JSON.parse(bluetoothInfo);
                    setIsBluetoothConnected(connectionData.connected || false);
                    setBluetoothDeviceName(connectionData.deviceName || 'Bluetooth Device');
                    setBluetoothConnection(connectionData);
                } else {
                    setIsBluetoothConnected(false);
                    setBluetoothDeviceName('');
                    setBluetoothConnection(null);
                }
            } catch (error) {
                setIsBluetoothConnected(false);
                setBluetoothDeviceName('');
                setBluetoothConnection(null);
            }
        };

        checkBluetoothConnection();
        const intervalId = setInterval(checkBluetoothConnection, 3000);

        return () => clearInterval(intervalId);
    }, []);

    const isAdmin = userRole === 'admin';

    const getConnectionMode = async (): Promise<'online' | 'offline'> => {
        try {
            const mode = await NetworkScanner.getApiBaseUrl();
            const isOnline = mode === 'online';
            setIsOnlineMode(isOnline);

            if (isOnline) {
                setTimeout(() => {
                    const syncService = OfflineSyncService.getInstance();
                    syncService.trySync().catch(syncError => {
                        console.log('📡 Immediate sync failed:', syncError);
                    });
                }, 1000);
            }

            return mode;
        } catch (error) {
            setIsOnlineMode(false);
            return 'offline';
        }
    };

    const availableIcons = ['folder', 'coffee', 'package', 'heart', 'bookmark', 'tag', 'gift', 'rose', 'menu'];

    // Load menu items
    const loadMenuItems = async () => {
        setLoading(true);
        try {
            const syncService = OfflineSyncService.getInstance();
            const connectionMode = await getConnectionMode();

            if (connectionMode === 'offline') {
                const offlineItems = await syncService.getItems();
                const items: MenuItem[] = offlineItems.map(item => ({
                    ...item,
                    isOffline: true
                }));
                setMenuItems(items);
                return;
            }

            const itemsCollection = collection(db, 'items');
            const itemsSnapshot = await getDocs(itemsCollection);

            const firebaseItems: MenuItem[] = itemsSnapshot.docs.map(doc => {
                const data = doc.data();
                return {
                    id: doc.id,
                    code: data.code || '',
                    name: data.name || '',
                    price: data.price || 0,
                    category: data.category || 'Uncategorized',
                    stocks: data.stocks || 0,
                    sales: data.sales || 0,
                    status: data.status !== false,
                    description: data.description || '',
                    image: data.image || undefined,
                    isOffline: false,
                    firebaseId: doc.id
                };
            });

            setMenuItems(firebaseItems);
        } catch (error) {
            console.error('❌ Error loading menu items:', error);
            const syncService = OfflineSyncService.getInstance();
            const offlineItems = await syncService.getItems();
            const items: MenuItem[] = offlineItems.map(item => ({
                ...item,
                isOffline: true
            }));
            setMenuItems(items);
            setIsOnlineMode(false);
        } finally {
            setLoading(false);
        }
    };

    // Load categories
    const loadCategories = async () => {
        setCategoriesLoading(true);
        try {
            const syncService = OfflineSyncService.getInstance();
            const connectionMode = await getConnectionMode();

            if (connectionMode === 'offline') {
                const offlineCategories = await syncService.getLocalCategories();
                const localItems = await syncService.getItems();
                const categoriesWithCounts: Category[] = offlineCategories.map((category: Category) => {
                    const itemsCount = localItems.filter(item =>
                        item.category.toLowerCase() === category.name.toLowerCase()
                    ).length;
                    return {
                        ...category,
                        items_count: itemsCount,
                        created_on: category.created_on || 'Unknown date',
                        isOffline: true
                    };
                });
                setCategories(categoriesWithCounts);
                return;
            }

            const categoriesCollection = collection(db, 'categories');
            const categoriesSnapshot = await getDocs(categoriesCollection);

            const firebaseCategories: Category[] = categoriesSnapshot.docs.map(doc => {
                const data = doc.data();
                return {
                    id: doc.id,
                    name: data.name || '',
                    icon: data.icon || 'folder',
                    items_count: data.items_count || 0,
                    created_on: data.created_on || data.created_at || 'Unknown date',
                    isOffline: false,
                    firebaseId: doc.id
                };
            });

            setCategories(firebaseCategories);
        } catch (error) {
            console.error('❌ [CATEGORY LOAD] Error loading categories:', error);
            const syncService = OfflineSyncService.getInstance();
            const offlineCategories = await syncService.getLocalCategories();
            const localItems = await syncService.getItems();
            const categoriesWithCounts: Category[] = offlineCategories.map((category: Category) => {
                const itemsCount = localItems.filter(item =>
                    item.category.toLowerCase() === category.name.toLowerCase()
                ).length;
                return {
                    ...category,
                    items_count: itemsCount,
                    created_on: category.created_on || 'Unknown date',
                    isOffline: true
                };
            });
            setCategories(categoriesWithCounts);
            setIsOnlineMode(false);
        } finally {
            setCategoriesLoading(false);
        }
    };

    // Load cups
    const loadCups = async () => {
        setCupsLoading(true);
        try {
            const syncService = OfflineSyncService.getInstance();
            const connectionMode = await getConnectionMode();

            if (connectionMode === 'offline') {
                const storedCups = await syncService.getCups();
                if (storedCups.length > 0) {
                    setCupItems(storedCups);
                } else {
                    const initialCups: CupItem[] = [
                        { id: '1', name: 'Small Cup', size: '8oz', stocks: 100, status: true, isOffline: true },
                        { id: '2', name: 'Medium Cup', size: '12oz', stocks: 100, status: true, isOffline: true },
                        { id: '3', name: 'Large Cup', size: '16oz', stocks: 100, status: true, isOffline: true },
                    ];
                    await syncService.saveCups(initialCups);
                    setCupItems(initialCups);
                }
                return;
            }

            const cupsCollection = collection(db, 'cups');
            const cupsSnapshot = await getDocs(cupsCollection);

            const firebaseCups: CupItem[] = cupsSnapshot.docs.map(doc => {
                const data = doc.data();
                return {
                    id: doc.id,
                    name: data.name || '',
                    size: data.size || '',
                    stocks: data.stocks || 0,
                    status: data.status !== false,
                    isOffline: false,
                    firebaseId: doc.id
                };
            });

            setCupItems(firebaseCups);
        } catch (error) {
            console.error('❌ Error loading cups:', error);
            const syncService = OfflineSyncService.getInstance();
            const storedCups = await syncService.getCups();
            if (storedCups.length > 0) {
                setCupItems(storedCups);
            } else {
                const initialCups: CupItem[] = [
                    { id: '1', name: 'Small Cup', size: '8oz', stocks: 100, status: true, isOffline: true },
                    { id: '2', name: 'Medium Cup', size: '12oz', stocks: 100, status: true, isOffline: true },
                    { id: '3', name: 'Large Cup', size: '16oz', stocks: 100, status: true, isOffline: true },
                ];
                setCupItems(initialCups);
            }
            setIsOnlineMode(false);
        } finally {
            setCupsLoading(false);
        }
    };

    useFocusEffect(
        React.useCallback(() => {
            loadMenuItems();
            loadCategories();
            loadCups();
        }, [])
    );

    const filteredItems = menuItems.filter(item =>
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.code.includes(searchQuery)
    );

    const filteredCategories = categories.filter(category =>
        category.name.toLowerCase().includes(searchQuery.toLowerCase())
    );

    const totalPages = Math.ceil(filteredItems.length / itemsPerPage);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const paginatedItems = filteredItems.slice(startIndex, startIndex + itemsPerPage);

    const handleAddNewItem = () => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can add new items.');
            return;
        }
        router.push('/add-item');
    };

    // Category Functions
    const openAddCategoryModal = () => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can add categories.');
            return;
        }
        setEditingCategory(null);
        setCategoryName('');
        setCategoryIcon('folder');
        setCategoryModalVisible(true);
    };

    const openEditCategoryModal = (category: Category) => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can edit categories.');
            return;
        }
        setEditingCategory(category);
        setCategoryName(category.name);
        setCategoryIcon(category.icon || 'folder');
        setCategoryModalVisible(true);
    };

    const closeCategoryModal = () => {
        setCategoryModalVisible(false);
        setEditingCategory(null);
        setCategoryName('');
        setCategoryIcon('folder');
        setSavingCategory(false);
    };

    // Item Edit Functions
    const openEditItemModal = (item: MenuItem) => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can edit items.');
            return;
        }
        setEditingItem(item);
        setEditItemStocks(item.stocks.toString());
        setEditItemPrice(item.price.toString());
        setEditItemCategory(item.category);
        setEditItemModal(true);
    };

    const closeEditItemModal = () => {
        setEditItemModal(false);
        setEditingItem(null);
        setEditItemStocks('');
        setEditItemPrice('');
        setEditItemCategory('');
        setShowCategoryDropdown(false);
    };

    const handleCategorySelect = (categoryName: string) => {
        setEditItemCategory(categoryName);
        setShowCategoryDropdown(false);
    };

    // Cup Functions
    const openAddCupModal = () => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can add cups.');
            return;
        }
        setEditingCup(null);
        setCupName('');
        setCupSize('');
        setCupStocks('100');
        setCupModalVisible(true);
    };

    const openEditCupModal = (cup: CupItem) => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can edit cups.');
            return;
        }
        setEditingCup(cup);
        setCupName(cup.name);
        setCupSize(cup.size || '');
        setCupStocks(cup.stocks.toString());
        setCupModalVisible(true);
    };

    const closeCupModal = () => {
        setCupModalVisible(false);
        setEditingCup(null);
        setCupName('');
        setCupSize('');
        setCupStocks('');
    };

    // Update item stocks, price, and category
    const updateItemStocksAndPrice = async (id: string, newStocks: number, newPrice: number, newCategory: string) => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can update items.');
            return;
        }

        try {
            const syncService = OfflineSyncService.getInstance();
            const connectionMode = await getConnectionMode();

            const itemToUpdate = menuItems.find(item => item.id === id);
            const isOfflineItem = itemToUpdate?.isOffline;

            if (connectionMode === 'offline' || isOfflineItem) {
                setMenuItems(prev => prev.map(item =>
                    item.id === id ? { ...item, stocks: newStocks, price: newPrice, category: newCategory } : item
                ));

                const localItems = await syncService.getItems();
                const updatedItems = localItems.map(item =>
                    item.id === id ? { ...item, stocks: newStocks, price: newPrice, category: newCategory } : item
                );
                await syncService.setItem('localItems', JSON.stringify(updatedItems));

                Alert.alert('Success', 'Item updated successfully in local storage');
                return;
            }

            if (itemToUpdate?.firebaseId) {
                const itemDoc = doc(db, 'items', itemToUpdate.firebaseId);
                await updateDoc(itemDoc, {
                    stocks: newStocks,
                    price: newPrice,
                    category: newCategory,
                    updated_at: new Date().toISOString()
                });

                setMenuItems(prev => prev.map(item =>
                    item.id === id ? { ...item, stocks: newStocks, price: newPrice, category: newCategory } : item
                ));

                const localItems = await syncService.getItems();
                const updatedItems = localItems.map(item =>
                    item.id === id ? { ...item, stocks: newStocks, price: newPrice, category: newCategory } : item
                );
                await syncService.setItem('localItems', JSON.stringify(updatedItems));

                Alert.alert('Success', 'Item updated successfully on Firebase');
            } else {
                Alert.alert('Error', 'Item not found in Firebase');
            }

        } catch (error) {
            console.error('❌ Error updating item:', error);
            Alert.alert('Error', 'Failed to update item');
        }
    };

    const saveItemChanges = async () => {
        if (!editingItem) return;

        const stocksValue = parseInt(editItemStocks);
        const priceValue = parseFloat(editItemPrice);

        if (isNaN(stocksValue) || stocksValue < 0) {
            Alert.alert('Error', 'Please enter a valid stock number');
            return;
        }

        if (isNaN(priceValue) || priceValue < 0) {
            Alert.alert('Error', 'Please enter a valid price');
            return;
        }

        if (!editItemCategory.trim()) {
            Alert.alert('Error', 'Please select a category');
            return;
        }

        await updateItemStocksAndPrice(editingItem.id, stocksValue, priceValue, editItemCategory);
        closeEditItemModal();
    };

    // Save category
    const saveCategory = async () => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can save categories.');
            return;
        }

        if (!categoryName.trim()) {
            Alert.alert('Error', 'Please enter category name');
            return;
        }

        setSavingCategory(true);

        try {
            const syncService = OfflineSyncService.getInstance();
            const connectionMode = await getConnectionMode();

            const categoryData = {
                name: categoryName.trim(),
                icon: categoryIcon,
                items_count: 0,
                created_on: new Date().toISOString(),
                ...(editingCategory && { id: editingCategory.id })
            };

            if (connectionMode === 'online') {
                try {
                    const firebaseData = {
                        name: categoryName.trim(),
                        icon: categoryIcon,
                        items_count: 0,
                        created_on: new Date().toISOString(),
                        updated_at: new Date().toISOString()
                    };

                    let firebaseId: string;

                    if (editingCategory && editingCategory.firebaseId) {
                        const categoryDoc = doc(db, 'categories', editingCategory.firebaseId);
                        await updateDoc(categoryDoc, firebaseData);
                        firebaseId = editingCategory.firebaseId;
                    } else {
                        const categoriesCollection = collection(db, 'categories');
                        const q = query(categoriesCollection, where('name', '==', categoryName.trim()));
                        const querySnapshot = await getDocs(q);

                        if (!querySnapshot.empty) {
                            Alert.alert('Error', 'Category with this name already exists in Firebase!');
                            setSavingCategory(false);
                            return;
                        }

                        const docRef = await addDoc(collection(db, 'categories'), firebaseData);
                        firebaseId = docRef.id;
                    }

                    const saveResult = await syncService.saveCategory({
                        ...categoryData,
                        id: firebaseId,
                        firebaseId: firebaseId,
                        icon: categoryIcon
                    }, true);

                    await loadCategories();
                    Alert.alert('Success', `Category "${categoryName}" saved successfully to Firebase!`);

                } catch (firebaseError) {
                    const localResult = await syncService.saveCategory(categoryData, false);
                    if (localResult.success) {
                        await loadCategories();
                        Alert.alert('Saved Locally', `Category "${categoryName}" saved to local storage. Will sync to Firebase when online.`);
                    } else {
                        Alert.alert('Error', 'Failed to save category to local storage.');
                    }
                }
            } else {
                const localResult = await syncService.saveCategory(categoryData, false);
                if (localResult.success) {
                    await loadCategories();
                    Alert.alert('Saved Locally', `Category "${categoryName}" saved to local storage. Will auto-sync when online.`);
                } else {
                    Alert.alert('Error', 'Failed to save category to local storage.');
                }
            }

            closeCategoryModal();

            setTimeout(() => {
                syncService.trySync().catch(syncError => {
                    console.log('📡 [AUTO SYNC] Immediate sync failed:', syncError);
                });
            }, 2000);

        } catch (error) {
            console.error('❌ [CATEGORY SAVE] Error saving category:', error);
            Alert.alert('Error', `Failed to save category: ${error instanceof Error ? error.message : 'Unknown error'}`);
        } finally {
            setSavingCategory(false);
        }
    };

    // Save cup
    const saveCup = async () => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can save cups.');
            return;
        }

        if (!cupName.trim()) {
            Alert.alert('Error', 'Please enter cup name');
            return;
        }

        if (!cupSize.trim()) {
            Alert.alert('Error', 'Please enter cup size');
            return;
        }

        const stocksValue = parseInt(cupStocks);
        if (isNaN(stocksValue) || stocksValue < 0) {
            Alert.alert('Error', 'Please enter valid stocks number');
            return;
        }

        try {
            const syncService = OfflineSyncService.getInstance();
            const connectionMode = await getConnectionMode();

            const cupData = {
                name: cupName,
                size: cupSize,
                stocks: stocksValue,
                status: true,
                ...(editingCup && { id: editingCup.id })
            };

            if (connectionMode === 'online') {
                try {
                    const firebaseData = {
                        name: cupName,
                        size: cupSize,
                        stocks: stocksValue,
                        status: true,
                        updated_at: new Date().toISOString()
                    };

                    let firebaseId: string;

                    if (editingCup && editingCup.firebaseId) {
                        const cupDoc = doc(db, 'cups', editingCup.firebaseId);
                        await updateDoc(cupDoc, firebaseData);
                        firebaseId = editingCup.firebaseId;
                    } else {
                        const docRef = await addDoc(collection(db, 'cups'), {
                            ...firebaseData,
                            created_at: new Date().toISOString()
                        });
                        firebaseId = docRef.id;
                    }

                    let localSuccess;
                    if (editingCup) {
                        const currentCups = await syncService.getCups();
                        const updatedCups = currentCups.map(cup =>
                            cup.id === editingCup.id
                                ? { ...cup, name: cupName, size: cupSize, stocks: stocksValue, firebaseId: firebaseId, isOffline: false }
                                : cup
                        );
                        await syncService.saveCups(updatedCups);
                        localSuccess = true;
                    } else {
                        const currentCups = await syncService.getCups();
                        const newCup: CupItem = {
                            id: firebaseId,
                            name: cupName,
                            size: cupSize,
                            stocks: stocksValue,
                            status: true,
                            isOffline: false,
                            firebaseId: firebaseId
                        };
                        const updatedCups = [...currentCups, newCup];
                        await syncService.saveCups(updatedCups);
                        localSuccess = true;
                    }

                    if (localSuccess) {
                        await loadCups();
                        Alert.alert('Success', `Cup "${cupName}" saved successfully to Firebase!`);
                    } else {
                        await loadCups();
                        Alert.alert('Success', `Cup "${cupName}" saved to Firebase!`);
                    }

                } catch (firebaseError) {
                    let localSuccess;
                    if (editingCup) {
                        const currentCups = await syncService.getCups();
                        const updatedCups = currentCups.map(cup =>
                            cup.id === editingCup.id
                                ? { ...cup, name: cupName, size: cupSize, stocks: stocksValue }
                                : cup
                        );
                        await syncService.saveCups(updatedCups);
                        localSuccess = true;
                    } else {
                        const currentCups = await syncService.getCups();
                        const newCup: CupItem = {
                            id: Date.now().toString(),
                            name: cupName,
                            size: cupSize,
                            stocks: stocksValue,
                            status: true,
                            isOffline: true
                        };
                        const updatedCups = [...currentCups, newCup];
                        await syncService.saveCups(updatedCups);
                        localSuccess = true;
                    }

                    if (localSuccess) {
                        await loadCups();
                        Alert.alert('Saved Locally', `Cup "${cupName}" saved to local storage. Auto-sync triggered for Firebase.`);
                    } else {
                        Alert.alert('Error', 'Failed to save cup to local storage.');
                    }
                }
            } else {
                let localSuccess;
                if (editingCup) {
                    const currentCups = await syncService.getCups();
                    const updatedCups = currentCups.map(cup =>
                        cup.id === editingCup.id
                            ? { ...cup, name: cupName, size: cupSize, stocks: stocksValue }
                            : cup
                    );
                    await syncService.saveCups(updatedCups);
                    localSuccess = true;
                } else {
                    const currentCups = await syncService.getCups();
                    const newCup: CupItem = {
                        id: Date.now().toString(),
                        name: cupName,
                        size: cupSize,
                        stocks: stocksValue,
                        status: true,
                        isOffline: true
                    };
                    const updatedCups = [...currentCups, newCup];
                    await syncService.saveCups(updatedCups);
                    localSuccess = true;
                }

                if (localSuccess) {
                    await loadCups();
                    Alert.alert('Saved Locally', `Cup "${cupName}" saved to local storage. Will auto-sync when online.`);
                } else {
                    Alert.alert('Error', 'Failed to save cup to local storage.');
                }
            }

            closeCupModal();

            setTimeout(() => {
                syncService.trySync().catch(syncError => {
                    console.log('📡 [AUTO SYNC] Immediate sync failed:', syncError);
                });
            }, 2000);

        } catch (error) {
            console.error('❌ [CUP SAVE] Error saving cup:', error);
            Alert.alert('Error', `Failed to save cup: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    };

    // Delete category
    const deleteCategory = async (id: string) => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can delete categories.');
            return;
        }

        Alert.alert(
            'Delete Category',
            'Are you sure you want to delete this category?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            const syncService = OfflineSyncService.getInstance();
                            const connectionMode = await getConnectionMode();

                            const categoryToDelete = categories.find(cat => cat.id === id);
                            if (!categoryToDelete) {
                                Alert.alert('Error', 'Category not found');
                                return;
                            }

                            const localSuccess = await syncService.deleteLocalCategory(id);

                            if (!localSuccess) {
                                Alert.alert('Error', 'Failed to delete category from local storage');
                                return;
                            }

                            const localItems = await syncService.getItems();
                            const itemsToUpdate = localItems.filter(item => item.category === categoryToDelete.name);

                            if (itemsToUpdate.length > 0) {
                                const updatedItems = localItems.map(item =>
                                    item.category === categoryToDelete.name
                                        ? { ...item, category: 'Uncategorized' }
                                        : item
                                );
                                await syncService.setItem('localItems', JSON.stringify(updatedItems));
                            }

                            if (connectionMode === 'online' && !categoryToDelete.isOffline && categoryToDelete.firebaseId) {
                                try {
                                    const categoryDoc = doc(db, 'categories', categoryToDelete.firebaseId);
                                    await deleteDoc(categoryDoc);

                                    if (itemsToUpdate.length > 0) {
                                        for (const item of itemsToUpdate) {
                                            if (!item.isOffline && item.firebaseId) {
                                                try {
                                                    const itemDoc = doc(db, 'items', item.firebaseId);
                                                    await updateDoc(itemDoc, {
                                                        category: 'Uncategorized',
                                                        updated_at: new Date().toISOString()
                                                    });
                                                } catch (itemError) {
                                                    console.log('⚠️ Failed to update item on Firebase:', item.name);
                                                }
                                            }
                                        }
                                    }

                                    Alert.alert('Success', 'Category deleted successfully from both local and Firebase!');

                                } catch (firebaseError) {
                                    const pendingDelete: PendingItem = {
                                        id: id,
                                        type: 'DELETE_CATEGORY',
                                        data: { id: id, name: categoryToDelete.name, firebaseId: categoryToDelete.firebaseId },
                                        timestamp: Date.now(),
                                        retryCount: 0
                                    };

                                    const pendingItems = await syncService.getPendingItems();
                                    const filteredPendingItems = pendingItems.filter(item => item.id !== id);

                                    await syncService.setItem('pendingItems', JSON.stringify(filteredPendingItems));

                                    Alert.alert('Deleted Locally', 'Category deleted from local storage. Firebase deletion will be retried later.');
                                }
                            } else {
                                if (!categoryToDelete.isOffline && categoryToDelete.firebaseId) {
                                    const pendingDelete: PendingItem = {
                                        id: id,
                                        type: 'DELETE_CATEGORY',
                                        data: { id: id, name: categoryToDelete.name, firebaseId: categoryToDelete.firebaseId },
                                        timestamp: Date.now(),
                                        retryCount: 0
                                    };

                                    const pendingItems = await syncService.getPendingItems();
                                    const filteredPendingItems = pendingItems.filter(item => item.id !== id);

                                    await syncService.setItem('pendingItems', JSON.stringify(filteredPendingItems));
                                }

                                Alert.alert('Deleted Locally', 'Category deleted from local storage.' + (!categoryToDelete.isOffline ? ' Will sync deletion when online.' : ''));
                            }

                            setCategories(prev => prev.filter(cat => cat.id !== id));
                            setMenuItems(prev => prev.map(item =>
                                item.category === categoryToDelete.name
                                    ? { ...item, category: 'Uncategorized' }
                                    : item
                            ));

                        } catch (error) {
                            console.error('❌ [FIREBASE DELETE] Error in delete process:', error);
                            Alert.alert('Error', `Failed to delete category: ${error instanceof Error ? error.message : 'Unknown error'}`);
                        }
                    }
                }
            ]
        );
    };

    // Delete cup
    const deleteCup = async (id: string) => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can delete cups.');
            return;
        }

        Alert.alert(
            'Delete Cup',
            'Are you sure you want to delete this cup?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            const syncService = OfflineSyncService.getInstance();
                            const connectionMode = await getConnectionMode();

                            const cupToDelete = cupItems.find(cup => cup.id === id);
                            if (!cupToDelete) {
                                Alert.alert('Error', 'Cup not found');
                                return;
                            }

                            const currentCups = await syncService.getCups();
                            const updatedCups = currentCups.filter(cup => cup.id !== id);
                            await syncService.saveCups(updatedCups);

                            if (connectionMode === 'online' && !cupToDelete.isOffline && cupToDelete.firebaseId) {
                                try {
                                    const cupDoc = doc(db, 'cups', cupToDelete.firebaseId);
                                    await deleteDoc(cupDoc);

                                    Alert.alert('Success', 'Cup deleted successfully from both local and Firebase!');

                                } catch (firebaseError) {
                                    const pendingDelete: PendingItem = {
                                        id: id,
                                        type: 'DELETE_CUP',
                                        data: { id: id, name: cupToDelete.name, firebaseId: cupToDelete.firebaseId },
                                        timestamp: Date.now(),
                                        retryCount: 0
                                    };

                                    const pendingItems = await syncService.getPendingItems();
                                    const filteredPendingItems = pendingItems.filter(item => item.id !== id);

                                    await syncService.setItem('pendingItems', JSON.stringify(filteredPendingItems));

                                    Alert.alert('Deleted Locally', 'Cup deleted from local storage. Firebase deletion will be retried later.');
                                }
                            } else {
                                if (!cupToDelete.isOffline && cupToDelete.firebaseId) {
                                    const pendingDelete: PendingItem = {
                                        id: id,
                                        type: 'DELETE_CUP',
                                        data: { id: id, name: cupToDelete.name, firebaseId: cupToDelete.firebaseId },
                                        timestamp: Date.now(),
                                        retryCount: 0
                                    };

                                    const pendingItems = await syncService.getPendingItems();
                                    const filteredPendingItems = pendingItems.filter(item => item.id !== id);

                                    await syncService.setItem('pendingItems', JSON.stringify(filteredPendingItems));
                                }

                                Alert.alert('Deleted Locally', 'Cup deleted from local storage.' + (!cupToDelete.isOffline ? ' Will sync deletion when online.' : ''));
                            }

                            setCupItems(prev => prev.filter(cup => cup.id !== id));

                        } catch (error) {
                            console.error('❌ [CUP DELETE] Error in delete process:', error);
                            Alert.alert('Error', `Failed to delete cup: ${error instanceof Error ? error.message : 'Unknown error'}`);
                        }
                    }
                }
            ]
        );
    };

    // Update cup stocks
    const updateCupStocks = async (id: string, newStocks: number) => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can update cup stocks.');
            return;
        }

        try {
            const syncService = OfflineSyncService.getInstance();
            const connectionMode = await getConnectionMode();

            const cupToUpdate = cupItems.find(cup => cup.id === id);
            const isOfflineCup = cupToUpdate?.isOffline;

            if (connectionMode === 'offline' || isOfflineCup) {
                setCupItems(prev => prev.map(cup =>
                    cup.id === id ? { ...cup, stocks: newStocks } : cup
                ));

                const updatedCups = cupItems.map(cup =>
                    cup.id === id ? { ...cup, stocks: newStocks } : cup
                );
                await syncService.saveCups(updatedCups);

                Alert.alert('Success', 'Cup stocks updated in local storage');
                return;
            }

            if (cupToUpdate?.firebaseId) {
                const cupDoc = doc(db, 'cups', cupToUpdate.firebaseId);
                await updateDoc(cupDoc, {
                    stocks: newStocks,
                    updated_at: new Date().toISOString()
                });

                setCupItems(prev => prev.map(cup =>
                    cup.id === id ? { ...cup, stocks: newStocks } : cup
                ));

                const updatedCups = cupItems.map(cup =>
                    cup.id === id ? { ...cup, stocks: newStocks } : cup
                );
                await syncService.saveCups(updatedCups);

                Alert.alert('Success', 'Cup stocks updated on Firebase');
            } else {
                Alert.alert('Error', 'Cup not found in Firebase');
            }

        } catch (error) {
            console.error('❌ Error updating cup stocks:', error);
            Alert.alert('Error', 'Failed to update cup stocks');
        }
    };

    const openEditStocksModal = (cup: CupItem) => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can edit cup stocks.');
            return;
        }
        setSelectedCup(cup);
        setNewStocks(cup.stocks.toString());
        setEditStocksModal(true);
    };

    const closeEditStocksModal = () => {
        setEditStocksModal(false);
        setSelectedCup(null);
        setNewStocks('');
    };

    const saveStocks = async () => {
        if (!selectedCup || !newStocks) return;

        const stocksValue = parseInt(newStocks);
        if (isNaN(stocksValue) || stocksValue < 0) {
            Alert.alert('Error', 'Please enter a valid number');
            return;
        }

        await updateCupStocks(selectedCup.id, stocksValue);
        closeEditStocksModal();
    };

    // Delete item
    const deleteItem = async (id: string) => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can delete items.');
            return;
        }

        Alert.alert(
            'Delete Item',
            'Are you sure you want to delete this item?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        setLoading(true);
                        try {
                            const syncService = OfflineSyncService.getInstance();
                            const connectionMode = await getConnectionMode();

                            const itemToDelete = menuItems.find(item => item.id === id);
                            if (!itemToDelete) {
                                Alert.alert('Error', 'Item not found');
                                return;
                            }

                            const isOfflineItem = itemToDelete?.isOffline;

                            const localSuccess = await syncService.deleteLocalItem(id);

                            if (!localSuccess) {
                                Alert.alert('Error', 'Failed to delete item from local storage');
                                return;
                            }

                            if (connectionMode === 'online' && !isOfflineItem && itemToDelete.firebaseId) {
                                try {
                                    const itemDoc = doc(db, 'items', itemToDelete.firebaseId);
                                    await deleteDoc(itemDoc);

                                    setMenuItems(prev => prev.filter(item => item.id !== id));

                                    Alert.alert('Success', 'Item deleted successfully from both local storage and Firebase!');

                                } catch (firebaseError) {
                                    const pendingDelete: PendingItem = {
                                        id: id,
                                        type: 'DELETE_ITEM',
                                        data: {
                                            id: id,
                                            name: itemToDelete.name,
                                            firebaseId: itemToDelete.firebaseId
                                        },
                                        timestamp: Date.now(),
                                        retryCount: 0
                                    };

                                    const pendingItems = await syncService.getPendingItems();
                                    const filteredPendingItems = pendingItems.filter(item => item.id !== id);
                                    filteredPendingItems.push(pendingDelete);

                                    await syncService.setItem('pendingItems', JSON.stringify(filteredPendingItems));

                                    setMenuItems(prev => prev.filter(item => item.id !== id));

                                    Alert.alert('Deleted Locally', 'Item deleted from local storage. Firebase deletion will be retried later.');
                                }
                            } else {
                                if (!isOfflineItem && itemToDelete.firebaseId) {
                                    const pendingDelete: PendingItem = {
                                        id: id,
                                        type: 'DELETE_ITEM',
                                        data: {
                                            id: id,
                                            name: itemToDelete.name,
                                            firebaseId: itemToDelete.firebaseId
                                        },
                                        timestamp: Date.now(),
                                        retryCount: 0
                                    };

                                    const pendingItems = await syncService.getPendingItems();
                                    const filteredPendingItems = pendingItems.filter(item => item.id !== id);
                                    filteredPendingItems.push(pendingDelete);

                                    await syncService.setItem('pendingItems', JSON.stringify(filteredPendingItems));
                                }

                                setMenuItems(prev => prev.filter(item => item.id !== id));

                                Alert.alert('Deleted Locally', 'Item deleted from local storage.' + (!isOfflineItem ? ' Will sync deletion when online.' : ''));
                            }

                        } catch (error) {
                            console.error('❌ Error in delete process:', error);
                            Alert.alert('Error', `Failed to delete item: ${error instanceof Error ? error.message : 'Unknown error'}`);
                        } finally {
                            setLoading(false);
                        }
                    }
                }
            ]
        );
    };

    // Toggle item status
    const toggleStatus = async (id: string) => {
        if (!isAdmin) {
            Alert.alert('Access Denied', 'Only administrators can toggle item status.');
            return;
        }

        try {
            const connectionMode = await getConnectionMode();
            if (connectionMode === 'offline') {
                setMenuItems(prev => prev.map(item =>
                    item.id === id ? { ...item, status: !item.status } : item
                ));
                return;
            }

            const item = menuItems.find(item => item.id === id);
            if (item?.firebaseId) {
                const itemDoc = doc(db, 'items', item.firebaseId);
                await updateDoc(itemDoc, {
                    status: !item.status,
                    updated_at: new Date().toISOString()
                });

                setMenuItems(prev => prev.map(item =>
                    item.id === id ? { ...item, status: !item.status } : item
                ));
            }
        } catch (error) {
            console.error('Error updating status:', error);
        }
    };

    // ==========================================
    // PRINTING & PREVIEW FUNCTIONS
    // ==========================================

    // ✅ NEW: Get today's consumed quantities per item name
    // Only counts items from DONE (paid) orders whose timestamp is TODAY.
    // Cancelled items and cancelled/other-day orders are excluded.
    const getTodayConsumedMap = async (): Promise<Record<string, number>> => {
        const consumedMap: Record<string, number> = {};

        // Start of today (local time)
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

        const isToday = (timestamp?: string) => {
            if (!timestamp) return false;
            try {
                const d = new Date(timestamp);
                if (isNaN(d.getTime())) return false;
                return d.getTime() >= startOfToday.getTime();
            } catch {
                return false;
            }
        };

        let allOrders: any[] = [];

        try {
            const syncService = OfflineSyncService.getInstance();
            const connectionMode = await getConnectionMode();

            if (connectionMode === 'online') {
                // Fetch ALL orders from Firebase (so yesterday's orders are excluded properly)
                const ordersCollection = collection(db, 'orders');
                const snapshot = await getDocs(ordersCollection);
                allOrders = snapshot.docs.map(d => ({ ...d.data(), firebaseId: d.id }));
            } else {
                // Offline → use local pendingReceipts
                const localOrders = await syncService.getPendingReceipts();
                allOrders = localOrders || [];
            }
        } catch (err) {
            console.log('⚠️ [PRINT] Failed to fetch orders for today-consumed calc:', err);
            // Fallback: try local
            try {
                const syncService = OfflineSyncService.getInstance();
                const localOrders = await syncService.getPendingReceipts();
                allOrders = localOrders || [];
            } catch {
                allOrders = [];
            }
        }

        // Only DONE / paid orders count as "consumed"
        const paidOrders = allOrders.filter(o => {
            const status = (o.status || '').toLowerCase();
            return status === 'paid' || status === 'done';
        });

        for (const order of paidOrders) {
            // Determine the order's timestamp. Prefer updated_at (when it became DONE),
            // fallback to timestamp / created_at.
            const orderTime =
                order.updated_at ||
                order.timestamp ||
                order.created_at ||
                '';

            if (!isToday(orderTime)) {
                // ✅ Skip previous-day orders
                continue;
            }

            const items = Array.isArray(order.items) ? order.items : [];
            for (const it of items) {
                if (!it || it.cancelled) continue; // skip cancelled items
                const name = (it.name || '').trim();
                const qty = Number(it.quantity) || 0;
                if (!name || qty <= 0) continue;

                // Case-insensitive grouping to be safe
                const key = name.toLowerCase();
                // Preserve display name (first occurrence)
                if (!consumedMap[key]) {
                    consumedMap[key] = 0;
                    (consumedMap as any)[`__display_${key}`] = name;
                }
                consumedMap[key] += qty;
            }
        }

        // Strip display helper keys
        const cleanMap: Record<string, number> = {};
        for (const k of Object.keys(consumedMap)) {
            if (k.startsWith('__display_')) continue;
            cleanMap[k] = consumedMap[k];
        }

        // Attach display names via a parallel map on the object itself
        // (we'll just re-lookup using menuItems when generating the receipt)

        return cleanMap;
    };

    const generateInventoryReceiptContent = async (): Promise<string> => {
        const currentDate = new Date();
        const dateStr = currentDate.toLocaleDateString();
        const currentTime = currentDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        // ✅ Fetch today's consumed map
        const consumedMap = await getTodayConsumedMap();

        let receiptContent = `\n\n       KAPESPOT INVENTORY\n`;
        receiptContent += `==============================\n`;
        receiptContent += `Date: ${dateStr} ${currentTime}\n`;
        receiptContent += `(Present Day Only)\n`;
        receiptContent += `==============================\n\n`;

        // Column headers
        receiptContent += `ITEM NAME         STOCKS  CONSUME\n`;
        receiptContent += `------------------------------\n`;

        let printedCount = 0;

        // Loop through items — but ONLY show ones with today's consumption > 0
        menuItems.forEach((item) => {
            const key = (item.name || '').trim().toLowerCase();
            const todayConsume = consumedMap[key] || 0;

            // ✅ Skip items with no consumption today
            if (todayConsume <= 0) return;

            printedCount++;

            // Truncate item name if too long
            let itemName = item.name.substring(0, 16);
            if (item.name.length > 16) {
                itemName = item.name.substring(0, 13) + '...';
            }

            const stocks = item.stocks.toString().padStart(6, ' ');
            const consume = todayConsume.toString().padStart(7, ' ');

            const line = `${itemName.padEnd(18, ' ')}${stocks} ${consume}\n`;
            receiptContent += line;
        });

        if (printedCount === 0) {
            receiptContent += `   (No consumption today)\n`;
        }

        receiptContent += `------------------------------\n`;
        receiptContent += `Items Consumed Today: ${printedCount}\n`;
        receiptContent += `==============================\n\n`;
        receiptContent += `   END OF INVENTORY REPORT\n\n\n`;

        return receiptContent;
    };

    // Open Preview Modal
    const openPreviewModal = async () => {
        if (menuItems.length === 0) {
            Alert.alert('No Data', 'There are no items to preview.');
            return;
        }
        try {
            const content = await generateInventoryReceiptContent();
            setPreviewContent(content);
            setPreviewModalVisible(true);
        } catch (err) {
            console.error('Preview error:', err);
            Alert.alert('Preview Error', 'Failed to generate preview.');
        }
    };

    // Close Preview Modal
    const closePreviewModal = () => {
        setPreviewModalVisible(false);
        setPreviewContent('');
    };

    // Print directly from Preview Modal
    const printFromPreview = async () => {
        if (!isBluetoothConnected || !bluetoothConnection) {
            Alert.alert('Bluetooth Not Connected', 'Please connect to a Bluetooth printer first in Settings.');
            return;
        }

        setIsPrinting(true);
        try {
            await sendToBluetoothPrinter(previewContent);
            closePreviewModal();
        } catch (error) {
            console.error('Print Error:', error);
            Alert.alert('Print Error', 'Failed to print inventory. Please check printer connection.');
        } finally {
            setIsPrinting(false);
        }
    };

    const printInventory = async () => {
        if (!isBluetoothConnected || !bluetoothConnection) {
            Alert.alert('Bluetooth Not Connected', 'Please connect to a Bluetooth printer first in Settings.');
            return;
        }

        if (menuItems.length === 0) {
            Alert.alert('No Data', 'There are no items to print.');
            return;
        }

        setIsPrinting(true);
        try {
            const receiptContent = await generateInventoryReceiptContent();
            await sendToBluetoothPrinter(receiptContent);
        } catch (error) {
            console.error('Print Error:', error);
            Alert.alert('Print Error', 'Failed to print inventory. Please check printer connection.');
        } finally {
            setIsPrinting(false);
        }
    };

    const sendToBluetoothPrinter = async (data: string) => {
        try {
            if (!isBluetoothConnected || !bluetoothConnection) {
                throw new Error('Bluetooth is not connected. Please connect to printer first.');
            }

            const syncService = OfflineSyncService.getInstance();
            const bluetoothService = await syncService.getItem('bluetoothService');

            if (!bluetoothService) {
                throw new Error('Bluetooth service not found');
            }

            const serviceData = JSON.parse(bluetoothService);
            const { peripheralId, serviceId, transfer } = serviceData;

            // Ensure BleManager is ready
            try {
                await BleManager.checkState();
            } catch {
                await BleManager.start({ showAlert: false });
            }

            // Thermal printer commands
            const initializePrinter = [0x1B, 0x40];
            const leftAlign = [0x1B, 0x61, 0x00];
            const lineFeed = [0x0A];
            const paperCut = [0x1D, 0x56, 0x41, 0x10];

            // Convert text to bytes
            const textBytes = Array.from(new TextEncoder().encode(data));

            // Split data into chunks
            const CHUNK_SIZE = 100;
            const chunks: number[][] = [];

            const firstChunk = [
                ...initializePrinter,
                ...leftAlign,
                ...textBytes.slice(0, CHUNK_SIZE)
            ];
            chunks.push(firstChunk);

            for (let i = CHUNK_SIZE; i < textBytes.length; i += CHUNK_SIZE) {
                chunks.push(textBytes.slice(i, i + CHUNK_SIZE));
            }

            const lastChunk = chunks[chunks.length - 1];
            lastChunk.push(...lineFeed, ...lineFeed, ...paperCut);

            // Send chunks with delay
            for (let i = 0; i < chunks.length; i++) {
                const chunk = chunks[i];
                await BleManager.write(
                    peripheralId,
                    serviceId,
                    transfer,
                    chunk,
                    chunk.length
                );

                if (i < chunks.length - 1) {
                    await new Promise(resolve => setTimeout(resolve, 100));
                }
            }

            Alert.alert('Print Success', 'Inventory printed successfully!');

        } catch (error) {
            let errorMessage = 'Print failed. ';
            if (error instanceof Error) {
                errorMessage += error.message;
            } else {
                errorMessage += 'Unknown error occurred.';
            }
            throw new Error(errorMessage);
        }
    };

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
                        {/* Header Section */}
                        <ThemedView style={styles.headerSection}>
                            <ThemedView style={styles.headerTopRow}>
                                <ThemedText style={styles.mainTitle}>
                                    {activeSidebar === 'food-items' && 'Food Items'}
                                    {activeSidebar === 'categories' && 'Categories'}
                                    {activeSidebar === 'cups' && 'Cups'}
                                </ThemedText>
                                
                                <ThemedView style={styles.headerButtonsRow}>
                                    {/* PREVIEW BUTTON */}
                                    <TouchableOpacity
                                        style={[
                                            styles.reloadButton,
                                            (menuItems.length === 0 || activeSidebar !== 'food-items') && styles.reloadButtonDisabled
                                        ]}
                                        onPress={openPreviewModal}
                                        disabled={menuItems.length === 0 || activeSidebar !== 'food-items'}
                                    >
                                        <Feather 
                                            name="eye" 
                                            size={18} 
                                            color={(menuItems.length === 0 || activeSidebar !== 'food-items') ? "#C4A484" : "#874E3B"} 
                                        />
                                    </TouchableOpacity>

                                    {/* PRINT INVENTORY BUTTON */}
                                    <TouchableOpacity
                                        style={[
                                            styles.reloadButton,
                                            (!isBluetoothConnected || menuItems.length === 0 || isPrinting || activeSidebar !== 'food-items') && styles.reloadButtonDisabled
                                        ]}
                                        onPress={printInventory}
                                        disabled={!isBluetoothConnected || menuItems.length === 0 || isPrinting || activeSidebar !== 'food-items'}
                                    >
                                        {isPrinting ? (
                                            <ActivityIndicator size="small" color="#C4A484" />
                                        ) : (
                                            <Feather 
                                                name="printer" 
                                                size={18} 
                                                color={(!isBluetoothConnected || menuItems.length === 0 || activeSidebar !== 'food-items') ? "#C4A484" : "#874E3B"} 
                                            />
                                        )}
                                    </TouchableOpacity>

                                    {/* Reload button */}
                                    <TouchableOpacity
                                        style={styles.reloadButton}
                                        onPress={() => {
                                            loadMenuItems();
                                            loadCategories();
                                            loadCups();
                                        }}
                                    >
                                        <Feather name="refresh-cw" size={18} color="#874E3B" />
                                    </TouchableOpacity>

                                    {activeSidebar === 'categories' && isAdmin && (
                                        <TouchableOpacity style={styles.addNewButton} onPress={openAddCategoryModal}>
                                            <Feather name="plus" size={16} color="#FFFEEA" />
                                            <ThemedText style={styles.addNewButtonText}>Add New</ThemedText>
                                        </TouchableOpacity>
                                    )}

                                    {activeSidebar === 'food-items' && isAdmin && (
                                        <TouchableOpacity style={styles.addNewButton} onPress={handleAddNewItem} disabled={loading}>
                                            <Feather name="plus" size={16} color="#FFFEEA" />
                                            <ThemedText style={styles.addNewButtonText}>
                                                {loading ? 'Loading...' : 'Add New'}
                                            </ThemedText>
                                        </TouchableOpacity>
                                    )}

                                    {activeSidebar === 'cups' && isAdmin && (
                                        <TouchableOpacity style={styles.addNewButton} onPress={openAddCupModal}>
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
                                    placeholder={
                                        activeSidebar === 'food-items' ? "Search Item" :
                                            activeSidebar === 'categories' ? "Search Category" :
                                                "Search Cup"
                                    }
                                    value={searchQuery}
                                    onChangeText={setSearchQuery}
                                    placeholderTextColor="#854442"
                                />
                            </ThemedView>
                        </ThemedView>

                        {/* Food Items Table */}
                        {activeSidebar === 'food-items' && (
                            <ThemedView style={styles.tableSection}>
                                 <ScrollView 
                                    horizontal 
                                    showsHorizontalScrollIndicator={true}
                                    contentContainerStyle={styles.horizontalScrollContent}
                                    overScrollMode="never"
                                    decelerationRate="fast"
                                    alwaysBounceHorizontal={false}
                                    bounces={true}
                                    bouncesZoom={false}
                                    canCancelContentTouches={true}
                                    scrollEventThrottle={16}
                                >
                                    <ThemedView style={styles.tableContainer}>
                                        <ThemedView style={styles.tableHeader}>
                                            <ThemedText style={[styles.headerText, styles.codeHeader]}>Code</ThemedText>
                                            <ThemedText style={[styles.headerText, styles.nameHeader]}>Item Name</ThemedText>
                                            <ThemedText style={[styles.headerText, styles.categoryHeader]}>Category</ThemedText>
                                            <ThemedText style={[styles.headerText, styles.stocksHeader]}>Stocks</ThemedText>
                                            <ThemedText style={[styles.headerText, styles.priceHeader]}>Price</ThemedText>
                                            <ThemedText style={[styles.headerText, styles.salesHeader]}>Sales</ThemedText>
                                            {isAdmin && (
                                                <ThemedText style={[styles.headerText, styles.actionsHeader]}>Actions</ThemedText>
                                            )}
                                        </ThemedView>

                                        <ScrollView style={styles.tableBodyScroll}>
                                            {loading ? (
                                                <ThemedView style={styles.loadingContainer}>
                                                    <ThemedText>Loading items...</ThemedText>
                                                </ThemedView>
                                            ) : paginatedItems.length === 0 ? (
                                                <ThemedView style={styles.emptyContainer}>
                                                    <ThemedText>No items found</ThemedText>
                                                </ThemedView>
                                            ) : (
                                                paginatedItems.map((item, index) => (
                                                    <ThemedView key={`${item.id}-${index}`} style={styles.tableRow}>
                                                        <ThemedText style={[styles.cellText, styles.codeCell]}>
                                                            {item.code}
                                                        </ThemedText>
                                                        <ThemedText style={[styles.cellText, styles.nameCell]}>{item.name}</ThemedText>
                                                        <ThemedText style={[styles.cellText, styles.categoryCell]}>{item.category}</ThemedText>
                                                        <ThemedText style={[styles.cellText, styles.stocksCell]}>{item.stocks}</ThemedText>
                                                        <ThemedText style={[styles.cellText, styles.priceCell]}>₱{item.price.toFixed(2)}</ThemedText>
                                                        <ThemedText style={[styles.cellText, styles.salesCell]}>{item.sales}</ThemedText>
                                                        {isAdmin && (
                                                            <ThemedView style={styles.actionsCell}>
                                                                <TouchableOpacity
                                                                    style={[
                                                                        styles.statusButton,
                                                                        item.status ? styles.statusActive : styles.statusInactive
                                                                    ]}
                                                                    onPress={() => toggleStatus(item.id)}
                                                                >
                                                                    <Feather
                                                                        name={item.status ? "check" : "x"}
                                                                        size={16}
                                                                        color={item.status ? "#16A34A" : "#DC2626"}
                                                                    />
                                                                </TouchableOpacity>
                                                                <TouchableOpacity
                                                                    style={styles.editButton}
                                                                    onPress={() => openEditItemModal(item)}
                                                                >
                                                                    <Feather name="edit-2" size={16} color="#874E3B" />
                                                                </TouchableOpacity>
                                                                <TouchableOpacity
                                                                    style={styles.deleteButton}
                                                                    onPress={() => deleteItem(item.id)}
                                                                >
                                                                    <Feather name="trash-2" size={16} color="#DC2626" />
                                                                </TouchableOpacity>
                                                            </ThemedView>
                                                        )}
                                                    </ThemedView>
                                                ))
                                            )}
                                        </ScrollView>
                                    </ThemedView>
                                </ScrollView>

                                <ThemedView style={styles.tableFooter}>
                                    <ThemedView style={styles.paginationContainer}>
                                        <ThemedView style={styles.itemsPerPage}>
                                            <ThemedText style={styles.paginationText}>Page</ThemedText>
                                        </ThemedView>

                                        <ThemedView style={styles.pageNavigation}>
                                            <TouchableOpacity
                                                style={[styles.pageButton, currentPage === 1 && styles.pageButtonDisabled]}
                                                onPress={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                                                disabled={currentPage === 1}
                                            >
                                                <Feather name="chevron-left" size={16} color={currentPage === 1 ? "#9CA3AF" : "#874E3B"} />
                                            </TouchableOpacity>

                                            {(() => {
                                                let firstPage, secondPage;
                                                
                                                if (currentPage % 2 === 1) {
                                                    firstPage = currentPage;
                                                    secondPage = currentPage + 1;
                                                } else {
                                                    firstPage = currentPage - 1;
                                                    secondPage = currentPage;
                                                }
                                                
                                                const pageNumbers = [];
                                                if (firstPage <= totalPages) pageNumbers.push(firstPage);
                                                if (secondPage <= totalPages) pageNumbers.push(secondPage);
                                                
                                                return (
                                                    <>
                                                        {pageNumbers.map((pageNum) => (
                                                            <TouchableOpacity
                                                                key={pageNum}
                                                                style={[
                                                                    styles.pageNumber,
                                                                    currentPage === pageNum && styles.pageNumberActive
                                                                ]}
                                                                onPress={() => setCurrentPage(pageNum)}
                                                            >
                                                                <ThemedText style={[
                                                                    styles.pageNumberText,
                                                                    currentPage === pageNum && styles.pageNumberTextActive
                                                                ]}>
                                                                    {pageNum}
                                                                </ThemedText>
                                                            </TouchableOpacity>
                                                        ))}
                                                        
                                                        {secondPage < totalPages && (
                                                            <ThemedText style={styles.pageDots}>...</ThemedText>
                                                        )}
                                                    </>
                                                );
                                            })()}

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
                            </ThemedView>
                        )}

                        {/* Categories Table */}
                        {activeSidebar === 'categories' && (
                            <ThemedView style={styles.tableSection}>
                                <ScrollView 
                                    horizontal 
                                    showsHorizontalScrollIndicator={true}
                                    contentContainerStyle={styles.horizontalScrollContent}
                                    overScrollMode="never"
                                    decelerationRate="fast"
                                    alwaysBounceHorizontal={false}
                                    bounces={true}
                                    bouncesZoom={false}
                                    canCancelContentTouches={true}
                                    scrollEventThrottle={16}
                                >
                                    <ThemedView style={styles.tableContainer}>
                                        <ThemedView style={styles.tableHeader}>
                                            <ThemedText style={[styles.headerText, styles.categoryIconHeader]}>Icon</ThemedText>
                                            <ThemedText style={[styles.headerText, styles.categoryNameHeader]}>Category Name</ThemedText>
                                            <ThemedText style={[styles.headerText, styles.categoryItemsHeader]}>Items in Category</ThemedText>
                                            <ThemedText style={[styles.headerText, styles.categoryDateHeader]}>Created on</ThemedText>
                                            {isAdmin && (
                                                <ThemedText style={[styles.headerText, styles.categoryActionsHeader]}>Actions</ThemedText>
                                            )}
                                        </ThemedView>

                                        <ScrollView style={styles.tableBodyScroll}>
                                            {categoriesLoading ? (
                                                <ThemedView style={styles.loadingContainer}>
                                                    <ThemedText>Loading categories...</ThemedText>
                                                </ThemedView>
                                            ) : filteredCategories.length === 0 ? (
                                                <ThemedView style={styles.emptyContainer}>
                                                    <ThemedText>No categories found</ThemedText>
                                                </ThemedView>
                                            ) : (
                                                filteredCategories.map((category, index) => (
                                                    <ThemedView key={`${category.id}-${index}`} style={styles.tableRow}>
                                                        <ThemedView style={[styles.categoryIconCell]}>
                                                            <Feather
                                                                name={(category.icon || 'folder') as any}
                                                                size={20}
                                                                color="#874E3B"
                                                            />
                                                        </ThemedView>
                                                        <ThemedText style={[styles.cellText, styles.categoryNameCell]}>
                                                            {category.name} {category.isOffline && '📱'}
                                                        </ThemedText>
                                                        <ThemedText style={[styles.cellText, styles.categoryItemsCell]}>
                                                            {category.items_count}
                                                        </ThemedText>
                                                        <ThemedText style={[styles.cellText, styles.categoryDateCell]}>
                                                            {category.created_on}
                                                        </ThemedText>
                                                        {isAdmin && (
                                                            <ThemedView style={styles.categoryActionsCell}>
                                                                <TouchableOpacity
                                                                    style={styles.editButton}
                                                                    onPress={() => openEditCategoryModal(category)}
                                                                >
                                                                    <Feather name="edit-2" size={16} color="#874E3B" />
                                                                </TouchableOpacity>
                                                                <TouchableOpacity
                                                                    style={styles.deleteButton}
                                                                    onPress={() => deleteCategory(category.id)}
                                                                >
                                                                    <Feather name="trash-2" size={16} color="#DC2626" />
                                                                </TouchableOpacity>
                                                                <ThemedView style={[
                                                                    styles.checkIndicator,
                                                                    category.isOffline ? styles.offlineCheck : styles.onlineCheck
                                                                ]}>
                                                                    <Feather
                                                                        name="check"
                                                                        size={14}
                                                                        color={category.isOffline ? "#666" : "#0084FF"}
                                                                    />
                                                                </ThemedView>
                                                            </ThemedView>
                                                        )}
                                                    </ThemedView>
                                                ))
                                            )}
                                        </ScrollView>
                                    </ThemedView>
                                </ScrollView>
                            </ThemedView>
                        )}

                        {/* Cups Table */}
                        {activeSidebar === 'cups' && (
                            <ThemedView style={styles.tableSection}>
                                <ScrollView 
                                    horizontal 
                                    showsHorizontalScrollIndicator={true}
                                    contentContainerStyle={styles.horizontalScrollContent}
                                    overScrollMode="never"
                                    decelerationRate="fast"
                                    alwaysBounceHorizontal={false}
                                    bounces={true}
                                    bouncesZoom={false}
                                    canCancelContentTouches={true}
                                    scrollEventThrottle={16}
                                >
                                    <ThemedView style={styles.tableContainer}>
                                        <ThemedView style={styles.tableHeader}>
                                            <ThemedText style={[styles.headerText, styles.cupNameHeader]}>Cup Name</ThemedText>
                                            <ThemedText style={[styles.headerText, styles.cupSizeHeader]}>Size</ThemedText>
                                            <ThemedText style={[styles.headerText, styles.cupStocksHeader]}>Stocks</ThemedText>
                                            {isAdmin && (
                                                <ThemedText style={[styles.headerText, styles.cupActionsHeader]}>Actions</ThemedText>
                                            )}
                                        </ThemedView>

                                        <ScrollView style={styles.tableBodyScroll}>
                                            {cupsLoading ? (
                                                <ThemedView style={styles.loadingContainer}>
                                                    <ThemedText>Loading cups...</ThemedText>
                                                </ThemedView>
                                            ) : cupItems.length === 0 ? (
                                                <ThemedView style={styles.emptyContainer}>
                                                    <ThemedText>No cups found</ThemedText>
                                                </ThemedView>
                                            ) : (
                                                cupItems.map((cup, index) => (
                                                    <ThemedView key={`${cup.id}-${index}`} style={styles.tableRow}>
                                                        <ThemedText style={[styles.cellText, styles.cupNameCell]}>
                                                            {cup.name} {cup.isOffline && '📱'}
                                                        </ThemedText>
                                                        <ThemedText style={[styles.cellText, styles.cupSizeCell]}>{cup.size || 'N/A'}</ThemedText>
                                                        <ThemedText style={[styles.cellText, styles.cupStocksCell]}>{cup.stocks}</ThemedText>
                                                        {isAdmin && (
                                                            <ThemedView style={styles.cupActionsCell}>
                                                                <TouchableOpacity
                                                                    style={styles.editButton}
                                                                    onPress={() => openEditCupModal(cup)}
                                                                >
                                                                    <Feather name="edit-2" size={16} color="#874E3B" />
                                                                </TouchableOpacity>
                                                                <TouchableOpacity
                                                                    style={styles.deleteButton}
                                                                    onPress={() => deleteCup(cup.id)}
                                                                >
                                                                    <Feather name="trash-2" size={16} color="#DC2626" />
                                                                </TouchableOpacity>
                                                                <TouchableOpacity
                                                                    style={styles.addStockButton}
                                                                    onPress={() => updateCupStocks(cup.id, cup.stocks + 10)}
                                                                >
                                                                    <Feather name="plus" size={16} color="#16A34A" />
                                                                </TouchableOpacity>
                                                                <TouchableOpacity
                                                                    style={styles.removeStockButton}
                                                                    onPress={() => updateCupStocks(cup.id, Math.max(0, cup.stocks - 10))}
                                                                >
                                                                    <Feather name="minus" size={16} color="#DC2626" />
                                                                </TouchableOpacity>
                                                            </ThemedView>
                                                        )}
                                                    </ThemedView>
                                                ))
                                            )}
                                        </ScrollView>
                                    </ThemedView>
                                </ScrollView>
                            </ThemedView>
                        )}
                    </ThemedView>
                </ThemedView>

                {/* ===== PREVIEW MODAL ===== */}
                <Modal
                    visible={previewModalVisible}
                    animationType="slide"
                    transparent={true}
                    onRequestClose={closePreviewModal}
                >
                    <ThemedView style={styles.modalOverlay}>
                        <ThemedView style={styles.previewModalContainer}>
                            <ThemedView style={styles.modalHeader}>
                                <ThemedView>
                                    <ThemedText style={styles.modalTitle}>Print Preview</ThemedText>
                                    <ThemedText style={styles.previewSubtitle}>Present Day Consumption Only</ThemedText>
                                </ThemedView>
                                <TouchableOpacity
                                    style={styles.closeButton}
                                    onPress={closePreviewModal}
                                >
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            <ScrollView
                                style={styles.previewScrollView}
                                showsVerticalScrollIndicator={true}
                            >
                                <ThemedText style={styles.previewText}>
                                    {previewContent}
                                </ThemedText>
                            </ScrollView>

                            <ThemedView style={styles.modalActions}>
                                <TouchableOpacity
                                    style={styles.cancelModalButton}
                                    onPress={closePreviewModal}
                                >
                                    <ThemedText style={styles.cancelModalButtonText}>
                                        Close
                                    </ThemedText>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[
                                        styles.saveModalButton,
                                        (!isBluetoothConnected || isPrinting) && styles.printButtonDisabled
                                    ]}
                                    onPress={printFromPreview}
                                    disabled={!isBluetoothConnected || isPrinting}
                                >
                                    {isPrinting ? (
                                        <ActivityIndicator size="small" color="#FFFEEA" />
                                    ) : (
                                        <>
                                            <Feather
                                                name="printer"
                                                size={16}
                                                color="#FFFEEA"
                                                style={{ marginRight: 6 }}
                                            />
                                            <ThemedText style={styles.saveModalButtonText}>
                                                Print Now
                                            </ThemedText>
                                        </>
                                    )}
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ThemedView>
                </Modal>

                {/* Edit Stocks Modal */}
                {editStocksModal && selectedCup && (
                    <ThemedView style={styles.modalOverlay}>
                        <ThemedView style={styles.modalContainer}>
                            <ThemedView style={styles.modalHeader}>
                                <ThemedText style={styles.modalTitle}>
                                    Edit Stocks - {selectedCup.name}
                                </ThemedText>
                                <TouchableOpacity
                                    style={styles.closeButton}
                                    onPress={closeEditStocksModal}
                                >
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            <ThemedView style={styles.modalActions}>
                                <TouchableOpacity
                                    style={styles.cancelModalButton}
                                    onPress={closeEditStocksModal}
                                >
                                    <ThemedText style={styles.cancelModalButtonText}>
                                        Cancel
                                    </ThemedText>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={styles.saveModalButton}
                                    onPress={saveStocks}
                                >
                                    <ThemedText style={styles.saveModalButtonText}>
                                        Save Changes
                                    </ThemedText>
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ThemedView>
                )}

                {/* Category Modal */}
                <Modal
                    visible={categoryModalVisible}
                    animationType="slide"
                    transparent={true}
                    onRequestClose={closeCategoryModal}
                    statusBarTranslucent={true}
                >
                    <ThemedView style={styles.modalOverlay}>
                        <ThemedView style={styles.modalContainer}>
                            <ThemedView style={styles.modalHeader}>
                                <ThemedText style={styles.modalTitle}>
                                    {editingCategory ? 'Edit Category' : 'Add New Category'}
                                </ThemedText>
                                <TouchableOpacity
                                    style={styles.closeButton}
                                    onPress={closeCategoryModal}
                                >
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            <ScrollView
                                style={styles.modalContentScroll}
                                keyboardShouldPersistTaps="handled"
                                showsVerticalScrollIndicator={false}
                            >
                                <ThemedView style={styles.modalContent}>
                                    <ThemedView style={styles.inputContainer}>
                                        <ThemedText style={styles.inputLabel}>
                                            Category Name:
                                        </ThemedText>
                                        <TextInput
                                            style={styles.textInput}
                                            value={categoryName}
                                            onChangeText={setCategoryName}
                                            placeholder="Enter category name"
                                            placeholderTextColor="#9CA3AF"
                                            autoFocus={true}
                                            returnKeyType="done"
                                            onSubmitEditing={saveCategory}
                                        />
                                    </ThemedView>

                                    <ThemedView style={styles.inputContainer}>
                                        <ThemedText style={styles.inputLabel}>
                                            Select Icon: {categoryIcon && `(Selected: ${categoryIcon})`}
                                        </ThemedText>
                                        <ScrollView
                                            horizontal
                                            style={styles.iconsContainer}
                                            keyboardShouldPersistTaps="handled"
                                            showsHorizontalScrollIndicator={false}
                                        >
                                            {availableIcons.map((icon) => (
                                                <TouchableOpacity
                                                    key={icon}
                                                    style={[
                                                        styles.iconOption,
                                                        categoryIcon === icon && styles.iconOptionSelected
                                                    ]}
                                                    onPress={() => {
                                                        setCategoryIcon(icon);
                                                    }}
                                                >
                                                    <Feather
                                                        name={icon as any}
                                                        size={20}
                                                        color={categoryIcon === icon ? "#FFFEEA" : "#854442"}
                                                    />
                                                    <ThemedText style={[
                                                        styles.iconText,
                                                        categoryIcon === icon && styles.iconTextSelected
                                                    ]}>
                                                        {icon}
                                                    </ThemedText>
                                                </TouchableOpacity>
                                            ))}
                                        </ScrollView>
                                    </ThemedView>
                                </ThemedView>
                            </ScrollView>

                            <ThemedView style={styles.modalActions}>
                                <TouchableOpacity
                                    style={styles.cancelModalButton}
                                    onPress={closeCategoryModal}
                                >
                                    <ThemedText style={styles.cancelModalButtonText}>
                                        Cancel
                                    </ThemedText>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={styles.saveModalButton}
                                    onPress={saveCategory}
                                    disabled={savingCategory}
                                >
                                    {savingCategory ? (
                                        <ActivityIndicator size="small" color="#FFFEEA" />
                                    ) : (
                                        <ThemedText style={styles.saveModalButtonText}>
                                            {editingCategory ? 'Update Category' : 'Add Category'}
                                        </ThemedText>
                                    )}
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ThemedView>
                </Modal>

                {/* Item Edit Modal */}
                <Modal
                    visible={editItemModal}
                    animationType="slide"
                    transparent={true}
                    onRequestClose={closeEditItemModal}
                >
                    <ThemedView style={styles.modalOverlay}>
                        <ThemedView style={styles.modalContainer}>
                            <ThemedView style={styles.modalHeader}>
                                <ThemedText style={styles.modalTitle}>
                                    Edit Item - {editingItem?.name}
                                </ThemedText>
                                <TouchableOpacity
                                    style={styles.closeButton}
                                    onPress={closeEditItemModal}
                                >
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            <ThemedView style={styles.modalContent}>
                                <ThemedView style={styles.inputContainer}>
                                    <ThemedText style={styles.inputLabel}>
                                        Current Stocks: {editingItem?.stocks}
                                    </ThemedText>
                                    <TextInput
                                        style={styles.stocksInput}
                                        value={editItemStocks}
                                        onChangeText={setEditItemStocks}
                                        keyboardType="numeric"
                                        placeholder="Enter new stocks"
                                        placeholderTextColor="#9CA3AF"
                                    />
                                </ThemedView>

                                <ThemedView style={styles.inputContainer}>
                                    <ThemedText style={styles.inputLabel}>
                                        Current Price: ₱{editingItem?.price.toFixed(2)}
                                    </ThemedText>
                                    <TextInput
                                        style={styles.stocksInput}
                                        value={editItemPrice}
                                        onChangeText={setEditItemPrice}
                                        keyboardType="numeric"
                                        placeholder="Enter new price"
                                        placeholderTextColor="#9CA3AF"
                                    />
                                </ThemedView>

                                <ThemedView style={styles.inputContainer}>
                                    <ThemedText style={styles.inputLabel}>
                                        Current Category: {editingItem?.category}
                                    </ThemedText>
                                    <TouchableOpacity
                                        style={styles.categoryDropdown}
                                        onPress={() => setShowCategoryDropdown(true)}
                                    >
                                        <ThemedText style={editItemCategory ? styles.categorySelectedText : styles.categoryPlaceholderText}>
                                            {editItemCategory || 'Select Category'}
                                        </ThemedText>
                                        <Feather name="chevron-down" size={20} color="#874E3B" />
                                    </TouchableOpacity>

                                    {/* Category Dropdown Modal */}
                                    <Modal
                                        visible={showCategoryDropdown}
                                        transparent={true}
                                        animationType="fade"
                                        onRequestClose={() => setShowCategoryDropdown(false)}
                                    >
                                        <TouchableOpacity
                                            style={styles.modalOverlay}
                                            activeOpacity={1}
                                            onPress={() => setShowCategoryDropdown(false)}
                                        >
                                            <ThemedView style={styles.dropdownContainer}>
                                                <ThemedView style={styles.dropdownHeader}>
                                                    <ThemedText style={styles.dropdownTitle}>Select Category</ThemedText>
                                                    <TouchableOpacity
                                                        style={styles.closeButton}
                                                        onPress={() => setShowCategoryDropdown(false)}
                                                    >
                                                        <Feather name="x" size={20} color="#874E3B" />
                                                    </TouchableOpacity>
                                                </ThemedView>

                                                <ScrollView style={styles.dropdownScrollView}>
                                                    {categories.map((category) => (
                                                        <TouchableOpacity
                                                            key={category.id}
                                                            style={[
                                                                styles.categoryOption,
                                                                editItemCategory === category.name && styles.categoryOptionSelected
                                                            ]}
                                                            onPress={() => handleCategorySelect(category.name)}
                                                        >
                                                            <ThemedText style={[
                                                                styles.categoryOptionText,
                                                                editItemCategory === category.name && styles.categoryOptionTextSelected
                                                            ]}>
                                                                {category.name}
                                                            </ThemedText>
                                                        </TouchableOpacity>
                                                    ))}
                                                </ScrollView>
                                            </ThemedView>
                                        </TouchableOpacity>
                                    </Modal>
                                </ThemedView>
                            </ThemedView>

                            <ThemedView style={styles.modalActions}>
                                <TouchableOpacity
                                    style={styles.cancelModalButton}
                                    onPress={closeEditItemModal}
                                >
                                    <ThemedText style={styles.cancelModalButtonText}>
                                        Cancel
                                    </ThemedText>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={styles.saveModalButton}
                                    onPress={saveItemChanges}
                                >
                                    <ThemedText style={styles.saveModalButtonText}>
                                        Save Changes
                                    </ThemedText>
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ThemedView>
                </Modal>

                {/* Cup Modal */}
                <Modal
                    visible={cupModalVisible}
                    animationType="slide"
                    transparent={true}
                    onRequestClose={closeCupModal}
                >
                    <ThemedView style={styles.modalOverlay}>
                        <ThemedView style={styles.modalContainer}>
                            <ThemedView style={styles.modalHeader}>
                                <ThemedText style={styles.modalTitle}>
                                    {editingCup ? 'Edit Cup' : 'Add New Cup'}
                                </ThemedText>
                                <TouchableOpacity
                                    style={styles.closeButton}
                                    onPress={closeCupModal}
                                >
                                    <Feather name="x" size={20} color="#874E3B" />
                                </TouchableOpacity>
                            </ThemedView>

                            <ThemedView style={styles.modalContent}>
                                <ThemedView style={styles.inputContainer}>
                                    <ThemedText style={styles.inputLabel}>
                                        Cup Name:
                                    </ThemedText>
                                    <TextInput
                                        style={styles.stocksInput}
                                        value={cupName}
                                        onChangeText={setCupName}
                                        placeholder="Enter cup name"
                                        placeholderTextColor="#9CA3AF"
                                    />
                                </ThemedView>

                                <ThemedView style={styles.inputContainer}>
                                    <ThemedText style={styles.inputLabel}>
                                        Size:
                                    </ThemedText>
                                    <TextInput
                                        style={styles.stocksInput}
                                        value={cupSize}
                                        onChangeText={setCupSize}
                                        placeholder="Enter cup size (e.g., 8oz, 12oz)"
                                        placeholderTextColor="#9CA3AF"
                                    />
                                </ThemedView>

                                <ThemedView style={styles.inputContainer}>
                                    <ThemedText style={styles.inputLabel}>
                                        Stocks:
                                    </ThemedText>
                                    <TextInput
                                        style={styles.stocksInput}
                                        value={cupStocks}
                                        onChangeText={setCupStocks}
                                        keyboardType="numeric"
                                        placeholder="Enter number of stocks"
                                        placeholderTextColor="#9CA3AF"
                                    />
                                </ThemedView>
                            </ThemedView>

                            <ThemedView style={styles.modalActions}>
                                <TouchableOpacity
                                    style={styles.cancelModalButton}
                                    onPress={closeCupModal}
                                >
                                    <ThemedText style={styles.cancelModalButtonText}>
                                        Cancel
                                    </ThemedText>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={styles.saveModalButton}
                                    onPress={saveCup}
                                >
                                    <ThemedText style={styles.saveModalButtonText}>
                                        {editingCup ? 'Update Cup' : 'Add Cup'}
                                    </ThemedText>
                                </TouchableOpacity>
                            </ThemedView>
                        </ThemedView>
                    </ThemedView>
                </Modal>
            </ImageBackground>
        </ThemedView>
    );
}

// Styles
const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#FFFEEA',
    },
    backgroundImage: {
        flex: 1,
    },
    content: {
        flex: 1,
        flexDirection: 'row',
        padding: 16,
        backgroundColor: 'transparent',
    },
    modeInfo: {
        fontSize: 12,
        color: '#874E3B',
        fontStyle: 'italic',
        marginTop: 4,
        backgroundColor: 'fffecaF2'
    },
    horizontalScrollContent: {
        flexGrow: 1,
    },
    sidebar: {
        width: 200,
        backgroundColor: "#fffecaF2",
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#854442',
        marginRight: 16,
        paddingVertical: 16,
    },
    sidebarHeader: {
        paddingHorizontal: 16,
        paddingBottom: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#E8D8C8',
        backgroundColor: "#fffecaF2",
        marginBottom: 8,
    },
    sidebarTitle: {
        fontSize: 16,
        color: '#874E3B',
        fontFamily: 'LobsterTwoRegular',
    },
    sidebarItem: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 12,
        marginHorizontal: 8,
        borderRadius: 8,
        gap: 12,
    },
    sidebarItemActive: {
        backgroundColor: '#874E3B',
    },
    sidebarText: {
        fontSize: 14,
        color: '#5A3921',
        fontWeight: '500',
    },
    sidebarTextActive: {
        color: '#FFFEEA',
    },
    mainContent: {
        flex: 1,
        borderRadius: 12,
        backgroundColor: 'transparent'
    },
    headerSection: {
        backgroundColor: "rgba(223, 204, 175, 0.7)",
        borderRadius: 12,
        padding: 12,
        borderWidth: 1,
        borderColor: '#854442',
        marginBottom: 10,
    },
    headerTopRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
        backgroundColor: 'transparent',
    },
    headerButtonsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        backgroundColor: "transparent",
    },
    mainTitle: {
        fontSize: 28,
        color: '#854442',
        fontFamily: 'LobsterTwoItalic',
        backgroundColor: 'transparent',
    },
    searchContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255, 254, 234, 0.95)',
        borderWidth: 1,
        borderColor: '#854442',
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 8,
        width: '100%',
    },
    searchIcon: {
        marginRight: 8,
    },
    searchInput: {
        flex: 1,
        fontSize: 14,
        color: '#5A3921',
    },
    addNewButton: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#854442',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 8,
        gap: 6,
    },
    addNewButtonText: {
        color: '#FFFEEA',
        fontSize: 14,
        fontWeight: 'bold',
    },
    reloadButton: {
        width: 38,
        height: 38,
        borderRadius: 8,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#854442',
    },
    reloadButtonDisabled: {
        backgroundColor: '#F5E6D3',
        borderColor: '#C4A484',
    },
    statusHeader: {
        flex: 1,
        textAlign: 'center',
    },
    statusCell: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 4,
        borderRadius: 6,
        marginHorizontal: 2,
    },
    onlineStatus: {
        backgroundColor: 'rgba(34, 197, 94, 0.1)',
        borderWidth: 1,
        borderColor: '#16A34A',
    },
    offlineStatus: {
        backgroundColor: 'rgba(239, 68, 68, 0.1)',
        borderWidth: 1,
        borderColor: '#DC2626',
    },
    statusText: {
        fontSize: 11,
        fontWeight: 'bold',
        textAlign: 'center',
    },
    tableSection: {
        flex: 1,
        backgroundColor: "rgba(223, 204, 175, 0.7)",
        borderRadius: 12,
        borderWidth: 1,
        borderBottomLeftRadius: 12,
        borderColor: '#854442',
        overflow: 'hidden',
    },
    tableContainer: {
        minWidth: 80,
        backgroundColor: 'rgba(223, 204, 175, 0.7)'
    },
    tableBodyScroll: {
        maxHeight: 800,
    },
    tableHeader: {
        flexDirection: 'row',
        backgroundColor: '#854442',
        paddingVertical: 12,
        paddingHorizontal: 8,
        borderBottomWidth: 2,
        borderBottomColor: '#854442',
    },
    headerText: {
        fontWeight: 'bold',
        color: '#FFFEEA',
        fontSize: 14,
    },
    tableRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingHorizontal: 8,
        borderBottomWidth: 1,
        borderBottomColor: '#E8D8C8',
        backgroundColor: "rgba(255, 254, 234, 0.95)",
    },
    cellText: {
        fontSize: 13,
        color: '#5A3921',
        fontWeight: '500',
    },
    codeHeader: {
        width: 100,
        textAlign: 'center',
    },
    nameHeader: {
        width: 200,
        textAlign: 'left',
        paddingLeft: 8,
    },
    categoryHeader: {
        width: 130,
        textAlign: 'center',
    },
    stocksHeader: {
        width: 80,
        textAlign: 'center',
    },
    priceHeader: {
        width: 100,
        textAlign: 'center',
    },
    salesHeader: {
        width: 80,
        textAlign: 'center',
    },
    actionsHeader: {
        width: 130,
        textAlign: 'center',
        
    },
    categoryIconHeader: {
        width: 70,
        textAlign: 'center',
        backgroundColor: 'transparent'
    },
    categoryNameHeader: {
        width: 200,
        textAlign: 'left',
        paddingLeft: 8,
    },
    categoryItemsHeader: {
        width: 130,
        textAlign: 'center',
    },
    categoryDateHeader: {
        width: 180,
        textAlign: 'center',
    },
    categoryActionsHeader: {
        width: 130,
        textAlign: 'center',
    },
    cupNameHeader: {
        width: 200,
        textAlign: 'left',
        paddingLeft: 8,
    },
    cupSizeHeader: {
        width: 100,
        textAlign: 'center',
    },
    cupStocksHeader: {
        width: 100,
        textAlign: 'center',
    },
    cupActionsHeader: {
        width: 180,
        textAlign: 'center',
        backgroundColor: 'transparent'
    },
    codeCell: {
        width: 100,
        textAlign: 'center',
        fontWeight: 'bold',
    },
    nameCell: {
        width: 200,
        textAlign: 'left',
        paddingLeft: 8,
    },
    categoryCell: {
        width: 130,
        textAlign: 'center',
    },
    stocksCell: {
        width: 80,
        textAlign: 'center',
        fontWeight: 'bold',
    },
    priceCell: {
        width: 100,
        textAlign: 'center',
        fontWeight: 'bold',
        color: '#874E3B',
    },
    salesCell: {
        width: 80,
        textAlign: 'center',
        fontWeight: 'bold',
    },
    actionsCell: {
        width: 130,
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 8,
        backgroundColor: 'transparent'
    },
    categoryIconCell: {
        width: 70,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: 'transparent'
    },
    categoryNameCell: {
        width: 200,
        textAlign: 'left',
        paddingLeft: 8,
    },
    categoryItemsCell: {
        width: 130,
        textAlign: 'center',
        fontWeight: 'bold',
    },
    categoryDateCell: {
        width: 180,
        textAlign: 'center',
        fontSize: 12,
    },
    categoryActionsCell: {
        width: 130,
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'transparent'
    },
    cupNameCell: {
        width: 200,
        textAlign: 'left',
        paddingLeft: 8,
    },
    cupSizeCell: {
        width: 100,
        textAlign: 'center',
    },
    cupStocksCell: {
        width: 100,
        textAlign: 'center',
        fontWeight: 'bold',
        fontSize: 16,
    },
    cupActionsCell: {
        width: 180,
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'transparent'
    },
    iconText: {
        fontSize: 10,
        color: '#874E3B',
        marginTop: 4,
        textAlign: 'center',
    },
    iconTextSelected: {
        color: '#FFFEEA',
    },
    modalContentScroll: {
        maxHeight: 400,
    },
    modalContent: {
        padding: 20,
        backgroundColor: 'transparent'
    },
    textInput: {
        backgroundColor: '#FFFFFF',
        borderWidth: 2,
        borderColor: '#854442',
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 12,
        fontSize: 16,
        color: '#5A3921',
    },
    checkIndicator: {
        width: 15,
        height: 15,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
    },
    onlineCheck: {
        backgroundColor: 'rgba(0, 132, 255, 0.1)',
        borderColor: '#0084FF',
    },
    offlineCheck: {
        backgroundColor: 'rgba(102, 102, 102, 0.1)',
        borderColor: '#666',
    },
    true1: {
        backgroundColor: '#fffecaF2'
    },
    statusButton: {
        width: 32,
        height: 32,
        borderRadius: 6,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#854442',
    },
    statusActive: {
        backgroundColor: '#DCFCE7',
        borderColor: '#16A34A',
    },
    statusInactive: {
        backgroundColor: '#FEE2E2',
        borderColor: '#DC2626',
    },
    editButton: {
        width: 32,
        height: 32,
        borderRadius: 6,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#854442',
    },
    deleteButton: {
        width: 32,
        height: 32,
        borderRadius: 6,
        backgroundColor: '#FEE2E2',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#DC2626',
    },
    stockButton: {
        width: 32,
        height: 32,
        borderRadius: 6,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#854442',
    },
    addStockButton: {
        width: 32,
        height: 32,
        borderRadius: 6,
        backgroundColor: '#DCFCE7',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#16A34A',
    },
    removeStockButton: {
        width: 32,
        height: 32,
        borderRadius: 6,
        backgroundColor: '#FEE2E2',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#DC2626',
    },
    tableFooter: {
        padding: 16,
        borderTopWidth: 1,
        borderTopColor: '#854442',
        backgroundColor: '#F5E6D3',
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    footerText: {
        fontSize: 14,
        color: '#5A3921',
        fontWeight: '500',
    },
    paginationContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 24,
        backgroundColor: '#F5E6D3',
    },
    itemsPerPage: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F5E6D3',
        gap: 4,
    },
    paginationText: {
        fontSize: 14,
        color: '#5A3921',
        fontWeight: '500',
    },
    pageSelector: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#854442',
        borderRadius: 4,
        paddingHorizontal: 6,
        paddingVertical: 4,
    },
    pageSelectorText: {
        fontSize: 14,
        color: '#5A3921',
        fontWeight: '500',
    },
    pageNavigation: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F5E6D3',
        gap: 8,
    },
    pageButton: {
        width: 32,
        height: 32,
        borderRadius: 4,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#854442',
    },
    pageButtonDisabled: {
        backgroundColor: '#F3F4F6',
        borderColor: '#D1D5DB',
    },
    pageNumber: {
        width: 32,
        height: 32,
        borderRadius: 4,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#854442',
    },
    pageNumberActive: {
        backgroundColor: '#874E3B',
        borderColor: '#874E3B',
    },
    pageNumberText: {
        fontSize: 14,
        color: '#5A3921',
        fontWeight: '500',
    },
    pageNumberTextActive: {
        color: '#FFFEEA',
    },
    pageDots: {
        fontSize: 14,
        color: '#5A3921',
        fontWeight: '500',
    },
    loadingContainer: {
        padding: 20,
        alignItems: 'center',
        backgroundColor: 'rgba(223, 204, 175, 0.7)',
        
    },
    emptyContainer: {
        padding: 20,
        alignItems: 'center',
        backgroundColor: 'transparent',
    },
    modalOverlay: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 1000,
    },
    modalContainer: {
        width: '80%',
        backgroundColor: '#FFFEEA',
        borderRadius: 12,
        borderWidth: 2,
        borderColor: '#854442',
        padding: 0,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 10,
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#E8D8C8',
        backgroundColor: '#F5E6D3',
        borderTopLeftRadius: 10,
        borderTopRightRadius: 10,
    },
    modalTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#874E3B',
        fontFamily: 'LobsterTwoRegular',
    },
    closeButton: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: '#FFFEEA',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#854442',
    },
    inputContainer: {
        marginTop: 16,
         backgroundColor: 'transparent'
    },
    inputLabel: {
        fontSize: 16,
        color: '#5A3921',
        fontWeight: '500',
        marginBottom: 8,
       
    },
    stocksInput: {
        backgroundColor: '#FFFFFF',
        borderWidth: 2,
        borderColor: '#854442',
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 12,
        fontSize: 16,
        color: '#5A3921',
        textAlign: 'center',
        fontWeight: 'bold',
    },
    modalActions: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        gap: 12,
        padding: 16,
        borderTopWidth: 1,
        borderTopColor: '#E8D8C8',
        backgroundColor: '#F5E6D3',
        borderBottomLeftRadius: 10,
        borderBottomRightRadius: 10,
    },
    cancelModalButton: {
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 6,
        backgroundColor: '#E8D8C8',
        borderWidth: 1,
        borderColor: '#854442',
    },
    cancelModalButtonText: {
        color: '#854442',
        fontSize: 14,
        fontWeight: 'bold',
    },
    saveModalButton: {
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 6,
        backgroundColor: '#854442',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    saveModalButtonText: {
        color: '#FFFEEA',
        fontSize: 14,
        fontWeight: 'bold',
    },
    printButtonDisabled: {
        backgroundColor: '#C4A484',
    },
    iconsContainer: {
        flexDirection: 'row',
        marginTop: 8,
    },
    iconOption: {
        width: 60,
        height: 60,
        borderRadius: 8,
        backgroundColor: '#F5E6D3',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 8,
        borderWidth: 1,
        borderColor: '#854442',
    },
    iconOptionSelected: {
        backgroundColor: '#874E3B',
        borderColor: '#874E3B',
    },
    categoryDropdown: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#854442',
        borderRadius: 6,
        paddingHorizontal: 12,
        paddingVertical: 10,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    categorySelectedText: {
        fontSize: 14,
        color: '#5A3921',
    },
    categoryPlaceholderText: {
        fontSize: 14,
        color: '#999',
    },
    dropdownContainer: {
        backgroundColor: '#FFFEEA',
        borderRadius: 8,
        borderWidth: 1,
        borderColor: '#854442',
        width: '80%',
        maxHeight: 300,
        overflow: 'hidden',
    },
    dropdownHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: '#854442',
        backgroundColor: "#fffecaF2"
    },
    dropdownTitle: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#874E3B',
    },
    dropdownScrollView: {
        maxHeight: 300 - 50,
    },
    categoryOption: {
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: '#F5E6D3',
    },
    categoryOptionSelected: {
        backgroundColor: '#874E3B',
    },
    categoryOptionText: {
        fontSize: 14,
        color: '#5A3921',
    },
    categoryOptionTextSelected: {
        color: '#FFFEEA',
        fontWeight: 'bold',
    },
    // Preview Modal Styles
    previewModalContainer: {
        width: '90%',
        maxHeight: '80%',
        backgroundColor: '#FFFEEA',
        borderRadius: 12,
        borderWidth: 2,
        borderColor: '#854442',
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 10,
    },
    previewSubtitle: {
        fontSize: 11,
        color: '#8B7355',
        fontStyle: 'italic',
        marginTop: 2,
    },
    previewScrollView: {
        maxHeight: 400,
        padding: 16,
        backgroundColor: '#FFFFFF',
    },
    previewText: {
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
        fontSize: 12,
        color: '#000000',
        lineHeight: 18,
        backgroundColor: '#FFFFFF',
    },
});