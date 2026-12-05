// app/(tabs)/add-item.tsx
import { useState, useEffect, useRef } from 'react';
import {
    StyleSheet,
    ScrollView,
    TextInput,
    TouchableOpacity,
    ImageBackground,
    Alert,
    Image,
    StatusBar,
    KeyboardAvoidingView,
    Platform,
    Modal,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Feather } from "@expo/vector-icons";
import Navbar from '@/components/Navbar';
import { router } from 'expo-router';
import * as NavigationBar from 'expo-navigation-bar';
import { useFocusEffect } from '@react-navigation/native';
import React from 'react';
import {
    getFirestore,
    collection,
    addDoc,
    getDocs
} from 'firebase/firestore';
import { app } from '@/lib/firebase-config';

interface Category {
    id: string;
    name: string;
    firebaseId?: string;
}
interface Cup {
    id: string;
    name: string;
    size?: string;
    stocks: number;
    firebaseId?: string;
}

// Function to convert image to base64
const convertImageToBase64 = async (uri: string): Promise<string | null> => {
    try {
        console.log('🔄 Converting image to base64...');

        const response = await fetch(uri);
        const blob = await response.blob();

        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
                const base64 = reader.result as string;
                console.log('✅ Image converted to base64, length:', base64.length);
                resolve(base64);
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    } catch (error) {
        console.error('❌ Error converting image to base64:', error);
        return null;
    }
};

// Function to validate image file
const validateImage = (uri: string): boolean => {
    const validExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
    const uriLower = uri.toLowerCase();

    const isValidExtension = validExtensions.some(ext => uriLower.endsWith(ext));
    if (!isValidExtension) {
        console.log('❌ Invalid image format:', uri);
        return false;
    }

    console.log('✅ Valid image format:', uri);
    return true;
};

export default function AddItemScreen() {
    const [loading, setLoading] = useState(false);
    const [categories, setCategories] = useState<Category[]>([]);
    const [cups, setCups] = useState<Cup[]>([]);
    const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);

    // Refs for auto-scrolling
    const scrollViewRef = useRef<ScrollView>(null);
    const nameInputRef = useRef<TextInput>(null);
    const codeInputRef = useRef<TextInput>(null);
    const priceInputRef = useRef<TextInput>(null);
    const stocksInputRef = useRef<TextInput>(null);
    const descriptionInputRef = useRef<TextInput>(null);

    // New item form state
    const [newItem, setNewItem] = useState({
        name: '',
        code: '',
        price: '',
        category: '',
        stocks: '',
        description: '',
        cupName: ''
    });

    const [imageUri, setImageUri] = useState<string | null>(null);
    const [imageBase64, setImageBase64] = useState<string | null>(null);

    // Initialize Firebase services
    const db = getFirestore(app);

    // Function to hide ALL navigation bars (status bar + navigation bar)
    const hideAllBars = async () => {
        try {
            StatusBar.setHidden(true);
            await NavigationBar.setVisibilityAsync('hidden');
        } catch (error) {
            console.log('❌ Error hiding bars:', error);
        }
    };

    // Function to restore ALL navigation bars
    const restoreAllBars = async () => {
        try {
            StatusBar.setHidden(false);
            await NavigationBar.setVisibilityAsync('visible');
            console.log('🔓 All bars restored');
        } catch (error) {
            console.log('❌ Error restoring bars:', error);
        }
    };

    // Hide ALL bars on component mount
    useEffect(() => {
        hideAllBars();

        const barCheckInterval = setInterval(() => {
            hideAllBars();
        }, 1500);

        return () => {
            clearInterval(barCheckInterval);
            restoreAllBars();
        };
    }, []);

    // Load categories from Firebase
    const loadCategories = async () => {
        try {
            console.log('🔥 Fetching categories from Firebase...');
            const categoriesCollection = collection(db, 'categories');
            const categoriesSnapshot = await getDocs(categoriesCollection);

            const firebaseCategories: Category[] = categoriesSnapshot.docs.map(doc => {
                const data = doc.data();
                return {
                    id: doc.id,
                    name: data.name || '',
                    firebaseId: doc.id
                };
            });

            console.log('📦 Categories loaded from Firebase:', firebaseCategories.length);
            setCategories(firebaseCategories);

        } catch (error) {
            console.error('❌ Error loading categories:', error);
            setCategories([]);
            Alert.alert('Error', 'Failed to load categories from Firebase. Please check your internet connection.');
        }
    };

    // Load cups from Firebase
    const loadCups = async () => {
        try {
            console.log('🔥 Loading cups from Firebase...');
            const cupsCollection = collection(db, 'cups');
            const cupsSnapshot = await getDocs(cupsCollection);

            const firebaseCups: Cup[] = cupsSnapshot.docs.map(doc => {
                const data = doc.data();
                return {
                    id: doc.id,
                    name: data.name || '',
                    size: data.size || '',
                    stocks: data.stocks || 0,
                    firebaseId: doc.id
                };
            });

            setCups(firebaseCups);
            console.log('✅ Loaded cups from Firebase:', firebaseCups.length, 'cups');

        } catch (error) {
            console.error('❌ Error loading cups:', error);
            setCups([]);
            Alert.alert('Error', 'Failed to load cups from Firebase. Please check your internet connection.');
        }
    };

    useEffect(() => {
        loadCategories();
        loadCups();
        requestPermissions();
    }, []);

    // Request permissions for camera and media library
    const requestPermissions = async () => {
        try {
            const cameraPerm = await ImagePicker.requestCameraPermissionsAsync();
            const mediaPerm = await ImagePicker.requestMediaLibraryPermissionsAsync();

            if (cameraPerm.status !== 'granted' || mediaPerm.status !== 'granted') {
                Alert.alert(
                    'Permissions required',
                    'Camera and media library access are required to capture or import images.'
                );
            }
        } catch (err) {
            console.warn('Permission error:', err);
        }
    };

    // Process and validate selected image
    const processSelectedImage = async (uri: string) => {
        try {
            console.log('🔄 Processing selected image...');

            if (!validateImage(uri)) {
                Alert.alert(
                    'Invalid Image Format',
                    'Please select a valid image file (JPG, JPEG, PNG, GIF, or WEBP).'
                );
                return false;
            }

            const base64 = await convertImageToBase64(uri);
            if (!base64) {
                Alert.alert('Error', 'Failed to process image. Please try another image.');
                return false;
            }

            if (base64.length > 900000) {
                Alert.alert(
                    'Image Too Large',
                    'The selected image is too large. Please choose a smaller image (under 900KB).'
                );
                return false;
            }

            setImageUri(uri);
            setImageBase64(base64);
            console.log('✅ Image processed successfully, base64 length:', base64.length);
            return true;

        } catch (error) {
            console.error('❌ Error processing image:', error);
            Alert.alert('Error', 'Failed to process image. Please try again.');
            return false;
        }
    };

    // Function to handle input focus with auto-scroll
    const handleInputFocus = (inputName: string, yOffset: number = 0) => {
        hideAllBars();

        setTimeout(() => {
            scrollViewRef.current?.scrollTo({
                y: yOffset,
                animated: true
            });
        }, 100);
    };

    // Open camera to capture an image
    const handleCapture = async () => {
        try {
            console.log('📸 Opening camera...');
            hideAllBars();

            const result = await ImagePicker.launchCameraAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                allowsEditing: true,
                aspect: [4, 3],
                quality: 0.6,
                base64: false
            });

            console.log('📷 Camera result:', result);

            setTimeout(() => { hideAllBars(); }, 100);
            setTimeout(() => { hideAllBars(); }, 500);
            setTimeout(() => { hideAllBars(); }, 1000);

            if (result && !result.canceled && result.assets && result.assets.length > 0) {
                const selectedImage = result.assets[0];
                console.log('✅ Image captured:', selectedImage.uri);

                const success = await processSelectedImage(selectedImage.uri);
                if (!success) {
                    setImageUri(null);
                    setImageBase64(null);
                }
            } else if (result && result.canceled) {
                console.log('❌ Camera cancelled by user');
            } else {
                console.log('❌ No image selected or unexpected result format');
            }
        } catch (error) {
            console.error('❌ Camera error:', error);
            Alert.alert('Error', 'Failed to capture image');
            hideAllBars();
        }
    };

    // Open image library to pick an image
    const handleImport = async () => {
        try {
            console.log('🖼️ Opening image library...');
            hideAllBars();

            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                allowsEditing: true,
                aspect: [4, 3],
                quality: 0.6,
                base64: false
            });

            console.log('📚 Image library result:', result);

            setTimeout(() => { hideAllBars(); }, 100);
            setTimeout(() => { hideAllBars(); }, 500);
            setTimeout(() => { hideAllBars(); }, 1000);

            if (result && !result.canceled && result.assets && result.assets.length > 0) {
                const selectedImage = result.assets[0];
                console.log('✅ Image selected:', selectedImage.uri);

                const success = await processSelectedImage(selectedImage.uri);
                if (!success) {
                    setImageUri(null);
                    setImageBase64(null);
                }
            } else if (result && result.canceled) {
                console.log('❌ Image selection cancelled by user');
            } else {
                console.log('❌ No image selected or unexpected result format');
            }
        } catch (error) {
            console.error('❌ Image library error:', error);
            Alert.alert('Error', 'Failed to import image');
            hideAllBars();
        }
    };

    // Save item to Firebase Firestore with image as base64
    const handleSaveItem = async () => {
        hideAllBars();

        // Validation
        if (!newItem.name || !newItem.code || !newItem.price || !newItem.category) {
            Alert.alert('Error', 'Please fill all required fields');
            return;
        }

        if (isNaN(parseFloat(newItem.price)) || parseFloat(newItem.price) <= 0) {
            Alert.alert('Error', 'Please enter a valid price');
            return;
        }

        setLoading(true);
        try {
            const itemData: any = {
                name: newItem.name,
                code: newItem.code,
                price: parseFloat(newItem.price),
                category: newItem.category,
                stocks: parseInt(newItem.stocks) || 0,
                description: newItem.description,
                cupName: newItem.cupName,
                status: true,
                sales: 0,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
            };

            if (imageBase64) {
                itemData.image_base64 = imageBase64;
                itemData.has_image = true;
                console.log('🖼️ Adding base64 image to item data, length:', imageBase64.length);
            }

            console.log('🚀 Saving item to Firebase...');

            // Save directly to Firebase
            const docRef = await addDoc(collection(db, 'items'), itemData);

            console.log('✅ Item saved to FIREBASE successfully:', {
                firebaseId: docRef.id,
                name: itemData.name
            });

            Alert.alert('Success', 'Item saved to Firebase successfully!', [
                {
                    text: 'OK',
                    onPress: () => {
                        router.back();
                        router.replace('/items');
                    }
                }
            ]);

        } catch (error) {
            console.error('❌ Firebase save error:', error);
            Alert.alert(
                'Error',
                'Failed to save item to Firebase. Please check your internet connection and try again.'
            );
        } finally {
            setLoading(false);
        }
    };

    const handleCancel = () => {
        hideAllBars();
        setNewItem({
            name: '',
            code: '',
            price: '',
            category: '',
            stocks: '',
            description: '',
            cupName: ''
        });
        setImageUri(null);
        setImageBase64(null);
        router.back();
        router.replace('/items');
    };

    // Refresh cups list from Firebase
    const refreshCups = async () => {
        try {
            console.log('🔥 Refreshing cups from Firebase...');
            const cupsCollection = collection(db, 'cups');
            const cupsSnapshot = await getDocs(cupsCollection);

            const firebaseCups: Cup[] = cupsSnapshot.docs.map(doc => {
                const data = doc.data();
                return {
                    id: doc.id,
                    name: data.name || '',
                    size: data.size || '',
                    stocks: data.stocks || 0,
                    firebaseId: doc.id
                };
            });

            setCups(firebaseCups);

        } catch (error) {
            console.error('❌ Error refreshing cups:', error);
            // Do not fall back to local storage — just keep current state
        }
    };

    // Add focus effect to refresh cups when screen comes into focus
    useFocusEffect(
        React.useCallback(() => {
            refreshCups();
        }, [])
    );

    // Function to handle category selection
    const handleCategorySelect = (categoryName: string) => {
        setNewItem(prev => ({ ...prev, category: categoryName }));
        setShowCategoryDropdown(false);
        hideAllBars();
    };

    return (
        <ThemedView style={styles.container}>
            <Navbar activeNav="items" />

            <ImageBackground
                source={require('@/assets/images/kape1.png')}
                style={styles.backgroundImage}
                resizeMode="cover"
            >
                <KeyboardAvoidingView
                    style={styles.content}
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                >
                    {/* Header Section */}
                    <ThemedView style={styles.headerSection}>
                        <TouchableOpacity
                            style={styles.backButton}
                            onPress={handleCancel}
                        >
                            <Feather name="arrow-left" size={24} color="#854442" />
                        </TouchableOpacity>

                        <ThemedText style={styles.mainTitle}>Add New Item</ThemedText>

                        <TouchableOpacity
                            style={styles.saveButton}
                            onPress={handleSaveItem}
                            disabled={loading}
                        >
                            <ThemedText style={styles.saveButtonText}>
                                {loading ? 'Saving...' : 'Save'}
                            </ThemedText>
                        </TouchableOpacity>
                    </ThemedView>

                    {/* Form Content */}
                    <ScrollView
                        ref={scrollViewRef}
                        style={styles.formContainer}
                        showsVerticalScrollIndicator={true}
                        contentContainerStyle={styles.scrollContent}
                    >
                        <ThemedView style={styles.formContent}>
                            <ThemedView style={styles.formSection}>
                                <ThemedText style={styles.sectionHeader}>Item Details</ThemedText>

                                {/* Cup Type Field */}
                                <ThemedView style={styles.formGroup}>
                                    <ThemedText style={styles.label}>Cup Type *</ThemedText>

                                    <ThemedView style={styles.cupSelectionContainer}>
                                        {cups.length > 0 ? (
                                            <ScrollView
                                                horizontal
                                                showsHorizontalScrollIndicator={false}
                                                style={styles.cupScrollView}
                                            >
                                                {cups.map((cup) => (
                                                    <TouchableOpacity
                                                        key={cup.id}
                                                        style={[
                                                            styles.cupOption,
                                                            newItem.cupName === cup.name && styles.cupOptionSelected
                                                        ]}
                                                        onPress={() => {
                                                            setNewItem(prev => ({
                                                                ...prev,
                                                                cupName: cup.name,
                                                                name: prev.name === '' ? `${cup.name} ${prev.code || ''}`.trim() : prev.name
                                                            }));
                                                            console.log('🥤 Selected cup:', cup.name, 'Stocks:', cup.stocks);
                                                        }}
                                                    >
                                                        <ThemedView style={styles.cupOptionContent}>
                                                            <ThemedText style={[
                                                                styles.cupOptionText,
                                                                newItem.cupName === cup.name && styles.cupOptionTextSelected
                                                            ]}>
                                                                {cup.name}
                                                            </ThemedText>
                                                            {cup.size && (
                                                                <ThemedText style={[
                                                                    styles.cupSizeText,
                                                                    newItem.cupName === cup.name && styles.cupSizeTextSelected
                                                                ]}>
                                                                    {cup.size}
                                                                </ThemedText>
                                                            )}
                                                            <ThemedText style={styles.cupStockText}>
                                                                Stock: {cup.stocks}
                                                            </ThemedText>
                                                        </ThemedView>
                                                    </TouchableOpacity>
                                                ))}
                                            </ScrollView>
                                        ) : (
                                            <ThemedText style={styles.noCupsText}>
                                                No cups available. Please add cups first.
                                            </ThemedText>
                                        )}
                                    </ThemedView>

                                    {newItem.cupName && (
                                        <ThemedView style={styles.selectedCupInfo}>
                                            <ThemedText style={styles.selectedCupText}>
                                                Selected: {newItem.cupName}
                                            </ThemedText>
                                        </ThemedView>
                                    )}
                                </ThemedView>

                                {/* Item Name */}
                                <ThemedView style={styles.formGroup}>
                                    <ThemedText style={styles.label}>Item Name *</ThemedText>
                                    <TextInput
                                        ref={nameInputRef}
                                        style={styles.input}
                                        value={newItem.name}
                                        onChangeText={(text) => setNewItem(prev => ({ ...prev, name: text }))}
                                        placeholder="Enter item name"
                                        onFocus={() => handleInputFocus('name', 0)}
                                        returnKeyType="next"
                                    />
                                </ThemedView>

                                {/* Item Code */}
                                <ThemedView style={styles.formGroup}>
                                    <ThemedText style={styles.label}>Item Code *</ThemedText>
                                    <TextInput
                                        ref={codeInputRef}
                                        style={styles.input}
                                        value={newItem.code}
                                        onChangeText={(text) => setNewItem(prev => ({ ...prev, code: text }))}
                                        placeholder="Enter item code"
                                        onFocus={() => handleInputFocus('code', 50)}
                                        returnKeyType="next"
                                    />
                                </ThemedView>

                                {/* Item Price and Stocks in Row */}
                                <ThemedView style={styles.formRow}>
                                    <ThemedView style={styles.formGroup}>
                                        <ThemedText style={styles.label}>Item Price *</ThemedText>
                                        <TextInput
                                            ref={priceInputRef}
                                            style={styles.input}
                                            value={newItem.price}
                                            onChangeText={(text) => setNewItem(prev => ({ ...prev, price: text }))}
                                            placeholder="0.00"
                                            keyboardType="decimal-pad"
                                            onFocus={() => handleInputFocus('price', 100)}
                                            returnKeyType="next"
                                        />
                                    </ThemedView>
                                    <ThemedView style={styles.formGroup}>
                                        <ThemedText style={styles.label}>Stocks</ThemedText>
                                        <TextInput
                                            ref={stocksInputRef}
                                            style={styles.input}
                                            value={newItem.stocks}
                                            onChangeText={(text) => setNewItem(prev => ({ ...prev, stocks: text }))}
                                            placeholder="0"
                                            keyboardType="numeric"
                                            onFocus={() => handleInputFocus('stocks', 150)}
                                            returnKeyType="next"
                                        />
                                    </ThemedView>
                                </ThemedView>

                                {/* Category */}
                                <ThemedView style={styles.formGroup}>
                                    <ThemedText style={styles.label}>Category *</ThemedText>
                                    <TouchableOpacity
                                        style={styles.categoryDropdown}
                                        onPress={() => {
                                            setShowCategoryDropdown(true);
                                            hideAllBars();
                                        }}
                                    >
                                        <ThemedText style={newItem.category ? styles.categorySelectedText : styles.categoryPlaceholderText}>
                                            {newItem.category || 'Select Category'}
                                        </ThemedText>
                                        <Feather name="chevron-down" size={20} color="#874E3B" />
                                    </TouchableOpacity>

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
                                                                newItem.category === category.name && styles.categoryOptionSelected
                                                            ]}
                                                            onPress={() => handleCategorySelect(category.name)}
                                                        >
                                                            <ThemedText style={[
                                                                styles.categoryOptionText,
                                                                newItem.category === category.name && styles.categoryOptionTextSelected
                                                            ]}>
                                                                {category.name}
                                                            </ThemedText>
                                                        </TouchableOpacity>
                                                    ))}
                                                </ScrollView>
                                            </ThemedView>
                                        </TouchableOpacity>
                                    </Modal>
                                    {categories.length > 0 && (
                                        <ThemedText style={styles.categoryHint}>
                                            Available: {categories.map(cat => cat.name).join(', ')}
                                        </ThemedText>
                                    )}
                                </ThemedView>

                                {/* Description */}
                                <ThemedView style={styles.formGroup}>
                                    <ThemedText style={styles.label}>Description</ThemedText>
                                    <TextInput
                                        ref={descriptionInputRef}
                                        style={[styles.input, styles.textArea]}
                                        value={newItem.description}
                                        onChangeText={(text) => setNewItem(prev => ({ ...prev, description: text }))}
                                        placeholder="Enter item description"
                                        multiline
                                        numberOfLines={3}
                                        onFocus={() => handleInputFocus('description', 250)}
                                        returnKeyType="done"
                                    />
                                </ThemedView>

                                {/* IMAGE UPLOAD SECTION */}
                                <ThemedView style={styles.imageSection}>
                                    <ThemedText style={styles.sectionHeader}>Upload Image</ThemedText>
                                    <ThemedView style={styles.imageUploadArea}>
                                        <ThemedView style={styles.imagePlaceholder}>
                                            {imageUri ? (
                                                <Image
                                                    source={{ uri: imageUri }}
                                                    style={styles.previewImage}
                                                    resizeMode="cover"
                                                />
                                            ) : (
                                                <>
                                                    <Feather name="image" size={48} color="#854442" />
                                                    <ThemedText style={styles.uploadText}>No image selected</ThemedText>
                                                </>
                                            )}
                                        </ThemedView>

                                        <ThemedView style={styles.uploadButtons}>
                                            <TouchableOpacity
                                                style={styles.uploadButton}
                                                onPress={handleCapture}
                                            >
                                                <ThemedText style={styles.uploadButtonText}>Capture</ThemedText>
                                            </TouchableOpacity>
                                            <TouchableOpacity
                                                style={styles.uploadButton}
                                                onPress={handleImport}
                                            >
                                                <ThemedText style={styles.uploadButtonText}>Import Image</ThemedText>
                                            </TouchableOpacity>
                                        </ThemedView>

                                        {imageUri && (
                                            <ThemedText style={styles.imageSelectedText}>
                                                ✓ Image selected (Base64)
                                            </ThemedText>
                                        )}
                                    </ThemedView>
                                </ThemedView>
                            </ThemedView>
                        </ThemedView>
                    </ScrollView>
                </KeyboardAvoidingView>
            </ImageBackground>
        </ThemedView>
    );
}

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
        padding: 16,
        backgroundColor: 'transparent',
    },
    suggestionContent: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    headerSection: {
        backgroundColor: "rgba(223, 204, 175, 0.7)",
        borderRadius: 12,
        padding: 16,
        borderWidth: 1,
        borderColor: '#854442',
        marginBottom: 16,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    backButton: {
        padding: 8,
    },
    mainTitle: {
        fontSize: 24,
        color: '#874E3B',
        fontFamily: 'LobsterTwoItalic',
        textAlign: 'center',
        flex: 1,
    },
    saveButton: {
        backgroundColor: '#854442',
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 6,
    },
    saveButtonText: {
        color: '#FFFEEA',
        fontSize: 14,
        fontWeight: 'bold',
    },
    formContainer: {
        flex: 1,
    },
    scrollContent: {
        flexGrow: 1,
    },
    formContent: {
        flexDirection: 'column',
        backgroundColor: 'transparent'
    },
    formSection: {
        backgroundColor: "rgba(255, 254, 234, 0.95)",
        borderRadius: 12,
        padding: 20,
        borderWidth: 1,
        borderColor: '#854442',
    },
    imageSection: {
        marginTop: 20,
        backgroundColor: "rgba(255, 254, 234, 0.95)",
        borderRadius: 12,
        padding: 20,
        borderWidth: 1,
        borderColor: '#854442',
    },
    sectionHeader: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#874E3B',
        marginBottom: 16,
    },
    formRow: {
        flexDirection: 'row',
        gap: 12,
        marginBottom: 16,
        backgroundColor: "rgba(255, 254, 234, 0.95)",
    },
    formGroup: {
        marginBottom: 16,
        backgroundColor: "rgba(255, 254, 234, 0.95)",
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
        backgroundColor: "rgba(223, 204, 175, 0.7)"
    },
    dropdownTitle: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#854442',
    },
    closeButton: {
        padding: 4,
    },
    dropdownScrollView: {
        maxHeight: 300 - 50,
    },
    label: {
        fontSize: 16,
        backgroundColor: 'transparent',
        marginBottom: 6,
        fontWeight: '600',
        color: "#854442"
    },
    input: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#854442',
        borderRadius: 6,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 14,
        color: '#5A3921',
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
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        justifyContent: 'center',
        alignItems: 'center',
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
    categoryHint: {
        fontSize: 12,
        color: '#874E3B',
        marginTop: 4,
        fontStyle: 'italic',
    },
    cupSelectionContainer: {
        marginBottom: 8,
        backgroundColor: "rgba(255, 254, 234, 0.95)",
    },
    cupScrollView: {
        maxHeight: 120,
    },
    cupOption: {
        backgroundColor: '#F5E6D3',
        borderWidth: 2,
        borderColor: '#854442',
        borderRadius: 8,
        padding: 12,
        marginRight: 8,
        minWidth: 100,
    },
    cupOptionSelected: {
        backgroundColor: '#874E3B',
        borderColor: '#874E3B',
    },
    cupOptionContent: {
        alignItems: 'center',
        backgroundColor: 'transparent'
    },
    cupOptionText: {
        fontSize: 14,
        fontWeight: 'bold',
        color: '#874E3B',
        textAlign: 'center',
    },
    cupOptionTextSelected: {
        color: '#FFFEEA',
    },
    cupSizeText: {
        fontSize: 12,
        color: '#874E3B',
        marginTop: 2,
    },
    cupSizeTextSelected: {
        color: '#FFFEEA',
    },
    cupStockText: {
        fontSize: 10,
        color: '#666',
        marginTop: 4,
    },
    selectedCupInfo: {
        backgroundColor: '#E8F5E8',
        padding: 8,
        borderRadius: 6,
        marginTop: 8,
        borderWidth: 1,
        borderColor: '#4CAF50',
    },
    selectedCupText: {
        fontSize: 12,
        color: '#2E7D32',
        fontWeight: 'bold',
        textAlign: 'center',
    },
    noCupsText: {
        fontSize: 12,
        color: '#666',
        fontStyle: 'italic',
        textAlign: 'center',
        padding: 12,
    },
    textArea: {
        height: 80,
        textAlignVertical: 'top',
    },
    imageUploadArea: {
        alignItems: 'center',
        backgroundColor: 'transparent'
    },
    imagePlaceholder: {
        width: 150,
        height: 150,
        backgroundColor: '#F5E6D3',
        borderWidth: 2,
        borderColor: '#854442',
        borderStyle: 'dashed',
        borderRadius: 8,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 12,
        overflow: 'hidden',
    },
    previewImage: {
        width: '100%',
        height: '100%',
    },
    uploadText: {
        fontSize: 12,
        color: '#874E3B',
        marginTop: 8,
        textAlign: 'center',
    },
    uploadButtons: {
        flexDirection: 'row',
        gap: 8,
        backgroundColor: 'transparent'
    },
    uploadButton: {
        backgroundColor: '#854442',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 6,
        marginHorizontal: 4,
    },
    uploadButtonText: {
        color: '#FFFEEA',
        fontSize: 12,
        fontWeight: 'bold',
    },
    imageSelectedText: {
        fontSize: 12,
        color: '#2E7D32',
        marginTop: 8,
        fontWeight: 'bold',
    },
});